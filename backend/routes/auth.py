import hashlib
import hmac
import os
import random
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from backend.db import events_col, password_resets_col, users_col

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
    {
        "name": "Rohan Das (POS Cashier)",
        "email": "cashier@smartretail.com",
        "password": "cashier123",
        "role": "cashier",
        "branch_id": "BRANCH_01",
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
    """Idempotently seed demo Director, Floor Manager, and POS Cashier accounts in MongoDB."""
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
                    "is_active": True,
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
                detail="Valid JWT Bearer token required. Please sign in.",
            )
        # Ensure account is still active in MongoDB
        doc = users_col().find_one({"email": user["email"]})
        if doc and not doc.get("is_active", True):
            raise HTTPException(
                status_code=403,
                detail="This account has been deactivated by the Supply Chain Director.",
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


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=4)


class ResetPasswordRequest(BaseModel):
    email: str = Field(min_length=4)
    reset_code: str = Field(min_length=4)
    new_password: str = Field(min_length=6)


class CreateStaffRequest(BaseModel):
    name: str = Field(min_length=2)
    email: str = Field(min_length=4)
    password: str = Field(min_length=6)
    role: str = Field(default="floor_manager")
    branch_id: str = Field(default="BRANCH_01")


class UpdateStaffRequest(BaseModel):
    name: Optional[str] = None
    branch_id: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None
    new_password: Optional[str] = Field(default=None, min_length=6)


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
        "is_active": True,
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

    if not user_doc.get("is_active", True):
        raise HTTPException(
            status_code=403,
            detail="Account is disabled. Please contact your Supply Chain Director.",
        )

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


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    email = payload.email.strip().lower()
    user_doc = users_col().find_one({"email": email})
    if not user_doc or user_doc.get("role", "customer") != "customer":
        raise HTTPException(
            status_code=404,
            detail="No online storefront customer account found for this email.",
        )

    code = f"{random.randint(100000, 999999)}"
    now = datetime.now(timezone.utc)
    password_resets_col().update_one(
        {"email": email},
        {
            "$set": {
                "email": email,
                "code": code,
                "used": False,
                "expires_at": now + timedelta(minutes=15),
                "created_at": now,
            }
        },
        upsert=True,
    )
    return {
        "status": "code_generated",
        "message": "Verification code generated (valid for 15 minutes).",
        "demo_reset_code": code,
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest):
    email = payload.email.strip().lower()
    rec = password_resets_col().find_one({"email": email, "used": False})
    if not rec or rec.get("code") != payload.reset_code.strip():
        raise HTTPException(status_code=400, detail="Invalid verification code.")

    expires_at = rec.get("expires_at")
    if isinstance(expires_at, datetime):
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > expires_at:
            raise HTTPException(status_code=400, detail="Verification code has expired.")

    users_col().update_one(
        {"email": email, "role": "customer"},
        {"$set": {"password_hash": _hash_password(payload.new_password)}},
    )
    password_resets_col().update_one({"_id": rec["_id"]}, {"$set": {"used": True}})
    return {"status": "password_reset", "message": "Password updated successfully. You can now sign in."}


@router.get("/me")
def me(authorization: Optional[str] = Header(default=None)):
    user = decode_optional_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return {"user": user}


@router.get("/me/activity")
def my_activity(user: dict = Depends(require_roles("customer", "floor_manager", "cashier", "supply_chain_director"))):
    docs = list(
        events_col()
        .find({"user_email": user["email"].lower()}, {"_id": 0})
        .sort("created_at", -1)
        .limit(30)
    )
    for d in docs:
        if isinstance(d.get("created_at"), datetime):
            d["created_at"] = d["created_at"].isoformat()
    return {"activity": docs}


# ---- Director-Only Staff Management (Floor Managers & POS Cashiers) ----


@router.get("/staff")
def list_staff(
    director: dict = Depends(require_roles("supply_chain_director")),
):
    ensure_demo_staff_accounts()
    docs = list(
        users_col()
        .find({"role": {"$in": ["floor_manager", "cashier", "supply_chain_director"]}})
        .sort("created_at", -1)
    )
    staff = []
    for d in docs:
        created = d.get("created_at")
        staff.append(
            {
                "name": d.get("name", ""),
                "email": d.get("email", ""),
                "role": d.get("role", "floor_manager"),
                "branch_id": d.get("branch_id", "BRANCH_01"),
                "is_active": bool(d.get("is_active", True)),
                "created_at": created.isoformat() if isinstance(created, datetime) else "",
            }
        )
    return {"staff": staff}


@router.post("/staff")
def create_staff_account(
    payload: CreateStaffRequest,
    director: dict = Depends(require_roles("supply_chain_director")),
):
    role = payload.role.strip().lower()
    if role not in ("floor_manager", "cashier"):
        raise HTTPException(status_code=400, detail="Role must be 'floor_manager' or 'cashier'.")

    email = payload.email.strip().lower()
    if users_col().find_one({"email": email}):
        raise HTTPException(status_code=409, detail=f"Account '{email}' already exists.")

    now = datetime.now(timezone.utc)
    doc = {
        "name": payload.name.strip(),
        "email": email,
        "password_hash": _hash_password(payload.password),
        "role": role,
        "branch_id": payload.branch_id.strip().upper(),
        "is_active": True,
        "created_by": director["email"],
        "created_at": now,
    }
    users_col().insert_one(doc)
    return {
        "status": "created",
        "staff": {
            "name": doc["name"],
            "email": doc["email"],
            "role": doc["role"],
            "branch_id": doc["branch_id"],
            "is_active": True,
            "created_at": now.isoformat(),
        },
    }


@router.patch("/staff/{email}")
def update_staff_account(
    email: str,
    payload: UpdateStaffRequest,
    director: dict = Depends(require_roles("supply_chain_director")),
):
    target_email = email.strip().lower()
    existing = users_col().find_one({"email": target_email})
    if not existing or existing.get("role") == "customer":
        raise HTTPException(status_code=404, detail="Staff account not found.")

    if target_email == director["email"].lower() and payload.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own Director account.")

    updates = {}
    if payload.name is not None and payload.name.strip():
        updates["name"] = payload.name.strip()
    if payload.branch_id is not None and payload.branch_id.strip():
        updates["branch_id"] = payload.branch_id.strip().upper()
    if payload.role is not None:
        if payload.role not in ("floor_manager", "cashier"):
            raise HTTPException(status_code=400, detail="Role must be 'floor_manager' or 'cashier'.")
        updates["role"] = payload.role
    if payload.is_active is not None:
        updates["is_active"] = payload.is_active
    if payload.new_password:
        updates["password_hash"] = _hash_password(payload.new_password)

    if updates:
        users_col().update_one({"email": target_email}, {"$set": updates})

    updated = users_col().find_one({"email": target_email})
    return {
        "status": "updated",
        "staff": {
            "name": updated["name"],
            "email": updated["email"],
            "role": updated["role"],
            "branch_id": updated.get("branch_id", "BRANCH_01"),
            "is_active": bool(updated.get("is_active", True)),
        },
    }


@router.delete("/staff/{email}")
def delete_staff_account(
    email: str,
    director: dict = Depends(require_roles("supply_chain_director")),
):
    target_email = email.strip().lower()
    if target_email == director["email"].lower():
        raise HTTPException(status_code=400, detail="You cannot delete your own Director account.")
    res = users_col().delete_one(
        {"email": target_email, "role": {"$in": ["floor_manager", "cashier"]}}
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Managed staff account not found.")
    return {"status": "deleted", "email": target_email}
