import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field
from backend.db import users_col

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])

JWT_SECRET = os.getenv("JWT_SECRET", "smartretail-freshmart-dev-secret-2026")
JWT_ALGO = "HS256"

DEMO_STAFF_ACCOUNTS = [
    {
        "name": "Elena Vance (Director)",
        "email": "director@smartretail.com",
        "password": "director123",
        "role": "supply_chain_director",
        "branch_id": "ALL",
    },
    {
        "name": "Marcus Chen (Floor Mgr)",
        "email": "floor@smartretail.com",
        "password": "floor123",
        "role": "floor_manager",
        "branch_id": "BRANCH_01",
    },
    {
        "name": "Priya Nair (Floor Mgr)",
        "email": "floor2@smartretail.com",
        "password": "floor123",
        "role": "floor_manager",
        "branch_id": "BRANCH_02",
    },
]


def _hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        salt, expected = stored.split("$", 1)
    except ValueError:
        return False
    candidate = _hash_password(password, salt).split("$", 1)[1]
    return hmac.compare_digest(candidate, expected)


def ensure_demo_staff_accounts():
    """Idempotently seed demo Floor Manager and Supply Chain Director accounts in MongoDB."""
    now = datetime.now(timezone.utc)
    col = users_col()
    for acct in DEMO_STAFF_ACCOUNTS:
        if not col.find_one({"email": acct["email"]}):
            col.insert_one(
                {
                    "name": acct["name"],
                    "email": acct["email"],
                    "password_hash": _hash_password(acct["password"]),
                    "role": acct["role"],
                    "branch_id": acct["branch_id"],
                    "created_at": now,
                }
            )


def _create_token(user_doc: dict) -> str:
    payload = {
        "sub": user_doc["email"],
        "name": user_doc["name"],
        "role": user_doc.get("role", "customer"),
        "branch_id": user_doc.get("branch_id", "ALL"),
        "iat": datetime.now(timezone.utc),
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def decode_optional_user(authorization: Optional[str]) -> Optional[dict]:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        return {
            "email": data["sub"],
            "name": data["name"],
            "role": data.get("role", "customer"),
            "branch_id": data.get("branch_id", "ALL"),
            "exp": data.get("exp"),
        }
    except Exception:
        return None


def require_roles(*allowed_roles: str):
    """FastAPI dependency enforcing valid PyJWT token and role-based access control."""

    def _dependency(authorization: Optional[str] = Header(default=None)) -> dict:
        user = decode_optional_user(authorization)
        if not user:
            raise HTTPException(
                status_code=401,
                detail="Valid JWT Bearer token required. Please sign in to the dashboard.",
            )
        if allowed_roles and user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{user['role']}' is not authorized for this resource.",
            )
        return user

    return _dependency


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2)
    email: str = Field(min_length=4)
    password: str = Field(min_length=6)


class LoginRequest(BaseModel):
    email: str = Field(min_length=4)
    password: str = Field(min_length=1)


@router.post("/register")
def register(payload: RegisterRequest):
    email = payload.email.strip().lower()
    if users_col().find_one({"email": email}):
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    user_doc = {
        "name": payload.name.strip(),
        "email": email,
        "password_hash": _hash_password(payload.password),
        "role": "customer",
        "branch_id": "ONLINE",
        "created_at": datetime.now(timezone.utc),
    }
    users_col().insert_one(user_doc)
    token = _create_token(user_doc)
    return {
        "token": token,
        "user": {
            "name": user_doc["name"],
            "email": user_doc["email"],
            "role": user_doc["role"],
            "branch_id": user_doc["branch_id"],
        },
    }


@router.post("/login")
def login(payload: LoginRequest):
    ensure_demo_staff_accounts()
    email = payload.email.strip().lower()
    user_doc = users_col().find_one({"email": email})
    if not user_doc or not _verify_password(payload.password, user_doc.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = _create_token(user_doc)
    return {
        "token": token,
        "user": {
            "name": user_doc["name"],
            "email": user_doc["email"],
            "role": user_doc.get("role", "customer"),
            "branch_id": user_doc.get("branch_id", "ALL"),
        },
    }


@router.get("/me")
def me(authorization: Optional[str] = Header(default=None)):
    user = decode_optional_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return {"user": user}
