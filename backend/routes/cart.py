from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from backend.db import products_col, user_carts_col
from backend.routes.auth import require_roles
from backend.routes.products import serialize_product

router = APIRouter(prefix="/api/v1/cart", tags=["Cart"])


class CartItemInput(BaseModel):
    sku: str
    quantity: int = Field(ge=1, le=99)


class SaveCartRequest(BaseModel):
    items: List[CartItemInput] = Field(default_factory=list)


@router.get("")
def get_user_cart(
    user: dict = Depends(require_roles("customer", "floor_manager", "cashier", "supply_chain_director")),
):
    doc = user_carts_col().find_one({"user_email": user["email"].lower()})
    raw_items = doc.get("items", []) if doc else []
    hydrated = []
    for entry in raw_items:
        pdoc = products_col().find_one({"_id": entry["sku"], "status": "ACTIVE"})
        if pdoc:
            hydrated.append(
                {
                    "sku": entry["sku"],
                    "quantity": int(entry["quantity"]),
                    "product": serialize_product(pdoc),
                }
            )
    return {"items": hydrated}


@router.put("")
def save_user_cart(
    payload: SaveCartRequest,
    user: dict = Depends(require_roles("customer", "floor_manager", "cashier", "supply_chain_director")),
):
    email = user["email"].lower()
    clean_items = [{"sku": i.sku, "quantity": int(i.quantity)} for i in payload.items]
    user_carts_col().update_one(
        {"user_email": email},
        {
            "$set": {
                "user_email": email,
                "items": clean_items,
                "updated_at": datetime.now(timezone.utc),
            }
        },
        upsert=True,
    )
    return {"status": "saved", "count": len(clean_items)}
