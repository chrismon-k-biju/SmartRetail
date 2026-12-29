import time
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field
from backend.db import events_col, orders_col, products_col
from backend.kafka_bridge import publish_clickstream
from backend.routes.auth import decode_optional_user

router = APIRouter(prefix="/api/v1/orders", tags=["Orders"])


class OrderItemInput(BaseModel):
    sku: str
    quantity: int = Field(ge=1, le=99)


class CreateOrderRequest(BaseModel):
    session_id: str = "guest_session"
    customer_name: str = Field(min_length=1)
    customer_email: str = Field(min_length=3)
    delivery_address: str = Field(min_length=4)
    payment_method: str = "card"
    items: List[OrderItemInput] = Field(min_length=1)


@router.post("")
def create_order(
    payload: CreateOrderRequest,
    authorization: Optional[str] = Header(default=None),
):
    user = decode_optional_user(authorization)

    line_items = []
    subtotal = 0.0
    discount_total = 0.0
    tax_total = 0.0

    # 1. Validate all products and stock before mutating
    validated_docs = []
    for item in payload.items:
        doc = products_col().find_one({"_id": item.sku, "status": "ACTIVE"})
        if not doc:
            raise HTTPException(status_code=404, detail=f"SKU {item.sku} not found")
        inv = doc.get("inventory", {})
        available = int(inv.get("warehouse_stock", 0)) - int(inv.get("reserved_online", 0))
        if item.quantity > available:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock for {doc.get('name')} (available: {max(0, available)})",
            )
        validated_docs.append((item, doc))

    # 2. Atomically reserve/decrement stock & calculate totals
    for item, doc in validated_docs:
        res = products_col().update_one(
            {
                "_id": item.sku,
                "inventory.warehouse_stock": {"$gte": item.quantity},
            },
            {
                "$inc": {
                    "inventory.warehouse_stock": -item.quantity,
                    "inventory.reserved_online": item.quantity,
                },
                "$set": {"updated_at": datetime.now(timezone.utc)},
            },
        )
        if res.modified_count == 0:
            raise HTTPException(
                status_code=409,
                detail=f"Stock changed concurrently for {doc.get('name')}. Please retry.",
            )

        pricing = doc.get("pricing", {})
        mrp = float(pricing.get("mrp", 0))
        online_price = float(pricing.get("online_price", mrp))
        markdown_pct = float(pricing.get("active_markdown_pct", 0))
        tax_pct = float(pricing.get("tax_rate_pct", 0))

        effective_unit = round(online_price * (1.0 - markdown_pct / 100.0), 2)
        line_subtotal = round(effective_unit * item.quantity, 2)
        line_discount = round((mrp - effective_unit) * item.quantity, 2)
        line_tax = round(line_subtotal * (tax_pct / 100.0), 2)

        subtotal += line_subtotal
        discount_total += max(0.0, line_discount)
        tax_total += line_tax

        line_items.append(
            {
                "sku": item.sku,
                "name": doc.get("name"),
                "unit": doc.get("unit"),
                "quantity": item.quantity,
                "mrp": mrp,
                "effective_unit_price": effective_unit,
                "markdown_pct": markdown_pct,
                "tax_rate_pct": tax_pct,
                "line_total": round(line_subtotal + line_tax, 2),
            }
        )

    subtotal = round(subtotal, 2)
    discount_total = round(discount_total, 2)
    tax_total = round(tax_total, 2)
    delivery_fee = 0.0 if subtotal >= 49.0 else 4.99
    grand_total = round(subtotal + tax_total + delivery_fee, 2)

    now = datetime.now(timezone.utc)
    order_id = f"ORD-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"

    order_doc = {
        "_id": order_id,
        "order_id": order_id,
        "session_id": payload.session_id,
        "user_email": (user["email"] if user else payload.customer_email).lower(),
        "customer_name": payload.customer_name,
        "delivery_address": payload.delivery_address,
        "payment_method": payload.payment_method,
        "items": line_items,
        "subtotal": subtotal,
        "discount_total": discount_total,
        "tax_total": tax_total,
        "delivery_fee": delivery_fee,
        "grand_total": grand_total,
        "status": "CONFIRMED",
        "created_at": now,
    }
    orders_col().insert_one(order_doc)

    # 3. Emit checkout clickstream events for SmartRetail pipeline
    ts = time.time()
    for li in line_items:
        evt = {
            "session_id": payload.session_id,
            "sku": li["sku"],
            "event_type": "checkout",
            "dwell_time_seconds": 0,
            "quantity": li["quantity"],
            "order_id": order_id,
            "timestamp": ts,
        }
        events_col().insert_one({**evt, "created_at": now})
        publish_clickstream(evt)

    order_doc["created_at"] = now.isoformat()
    return {"status": "success", "order": order_doc}


@router.get("")
def list_orders(
    session_id: Optional[str] = None,
    authorization: Optional[str] = Header(default=None),
):
    user = decode_optional_user(authorization)
    query = {}
    if user:
        query["user_email"] = user["email"].lower()
    elif session_id:
        query["session_id"] = session_id
    else:
        return {"orders": []}

    docs = list(orders_col().find(query).sort("created_at", -1).limit(20))
    for d in docs:
        if isinstance(d.get("created_at"), datetime):
            d["created_at"] = d["created_at"].isoformat()
    return {"orders": docs}
