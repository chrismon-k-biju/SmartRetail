import time
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from backend.db import pos_bills_col, pos_telemetry_col, products_col
from backend.kafka_bridge import publish_pos_event
from backend.routes.auth import require_roles
from backend.routes.products import serialize_product

router = APIRouter(prefix="/api/v1/pos", tags=["POS Billing"])


class LoyaltyCheckinRequest(BaseModel):
    loyalty_id: str = Field(min_length=2)
    customer_name: Optional[str] = "Walk-in Member"
    branch_id: str = "BRANCH_01"
    terminal_id: str = "POS_01"


class PosBillItemInput(BaseModel):
    sku: str
    quantity: int = Field(ge=1, le=99)


class CreatePosBillRequest(BaseModel):
    branch_id: str = "BRANCH_01"
    terminal_id: str = "POS_01"
    cashier_name: str = "Cashier 01"
    loyalty_id: Optional[str] = None
    payment_method: str = "cash"
    amount_tendered: Optional[float] = None
    items: List[PosBillItemInput] = Field(min_length=1)


@router.get("/lookup/{code}")
def lookup_by_barcode_or_sku(code: str):
    code = code.strip()
    doc = products_col().find_one(
        {
            "status": "ACTIVE",
            "$or": [
                {"_id": code.upper()},
                {"barcode": code},
            ],
        }
    )
    if not doc:
        doc = products_col().find_one(
            {
                "status": "ACTIVE",
                "$or": [
                    {"name": {"$regex": code, "$options": "i"}},
                    {"brand": {"$regex": code, "$options": "i"}},
                ],
            }
        )
    if not doc:
        raise HTTPException(status_code=404, detail=f"No active product found for '{code}'")
    return serialize_product(doc)


@router.post("/loyalty-checkin")
def loyalty_checkin(
    payload: LoyaltyCheckinRequest,
    staff: dict = Depends(require_roles("cashier", "floor_manager", "supply_chain_director")),
):
    now = datetime.now(timezone.utc)
    branch = payload.branch_id if staff["role"] == "supply_chain_director" else staff.get("branch_id", payload.branch_id)
    evt = {
        "event_type": "loyalty_checkin",
        "branch_id": branch,
        "terminal_id": payload.terminal_id,
        "cashier_email": staff["email"],
        "loyalty_id": payload.loyalty_id.strip().upper(),
        "customer_name": payload.customer_name,
        "timestamp": time.time(),
    }
    pos_telemetry_col().insert_one({**evt, "created_at": now})
    kafka_ok = publish_pos_event(evt)
    return {
        "status": "checked_in",
        "loyalty_id": evt["loyalty_id"],
        "kafka_published": kafka_ok,
    }


@router.post("/bills")
def create_pos_bill(
    payload: CreatePosBillRequest,
    staff: dict = Depends(require_roles("cashier", "floor_manager", "supply_chain_director")),
):
    validated = []
    for item in payload.items:
        doc = products_col().find_one({"_id": item.sku, "status": "ACTIVE"})
        if not doc:
            raise HTTPException(status_code=404, detail=f"SKU {item.sku} not found")
        shelf_stock = int(doc.get("inventory", {}).get("shelf_stock", 0))
        if item.quantity > shelf_stock:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient shelf stock for {doc.get('name')} (on shelf: {shelf_stock})",
            )
        validated.append((item, doc))

    line_items = []
    subtotal = 0.0
    discount_total = 0.0
    tax_total = 0.0

    for item, doc in validated:
        res = products_col().update_one(
            {
                "_id": item.sku,
                "inventory.shelf_stock": {"$gte": item.quantity},
            },
            {
                "$inc": {"inventory.shelf_stock": -item.quantity},
                "$set": {"updated_at": datetime.now(timezone.utc)},
            },
        )
        if res.modified_count == 0:
            raise HTTPException(
                status_code=409,
                detail=f"Shelf stock changed concurrently for {doc.get('name')}. Please retry.",
            )

        pricing = doc.get("pricing", {})
        mrp = float(pricing.get("mrp", 0))
        pos_price = float(pricing.get("pos_price", mrp))
        markdown_pct = float(pricing.get("active_markdown_pct", 0))
        tax_pct = float(pricing.get("tax_rate_pct", 0))

        effective_unit = round(pos_price * (1.0 - markdown_pct / 100.0), 2)
        line_sub = round(effective_unit * item.quantity, 2)
        line_disc = round(max(0.0, (mrp - effective_unit) * item.quantity), 2)
        line_tax = round(line_sub * (tax_pct / 100.0), 2)

        subtotal += line_sub
        discount_total += line_disc
        tax_total += line_tax

        line_items.append(
            {
                "sku": item.sku,
                "barcode": doc.get("barcode", ""),
                "name": doc.get("name"),
                "unit": doc.get("unit"),
                "quantity": item.quantity,
                "mrp": mrp,
                "pos_unit_price": effective_unit,
                "markdown_pct": markdown_pct,
                "tax_rate_pct": tax_pct,
                "line_total": round(line_sub + line_tax, 2),
            }
        )

    subtotal = round(subtotal, 2)
    discount_total = round(discount_total, 2)
    tax_total = round(tax_total, 2)
    grand_total = round(subtotal + tax_total, 2)
    tendered = float(payload.amount_tendered) if payload.amount_tendered is not None else grand_total
    change_due = round(max(0.0, tendered - grand_total), 2)

    now = datetime.now(timezone.utc)
    bill_id = f"POS-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"

    effective_branch = (
        payload.branch_id
        if staff["role"] == "supply_chain_director"
        else staff.get("branch_id", payload.branch_id)
    )
    bill_doc = {
        "_id": bill_id,
        "bill_id": bill_id,
        "branch_id": effective_branch,
        "terminal_id": payload.terminal_id,
        "cashier_name": payload.cashier_name or staff["name"],
        "cashier_email": staff["email"],
        "loyalty_id": payload.loyalty_id.strip().upper() if payload.loyalty_id else None,
        "payment_method": payload.payment_method,
        "amount_tendered": round(tendered, 2),
        "change_due": change_due,
        "items": line_items,
        "subtotal": subtotal,
        "discount_total": discount_total,
        "tax_total": tax_total,
        "grand_total": grand_total,
        "channel": "OFFLINE_POS",
        "created_at": now,
    }
    pos_bills_col().insert_one(bill_doc)

    # Emit offline POS telemetry events for SmartRetail analytics & Kafka
    ts = time.time()
    for li in line_items:
        evt = {
            "event_type": "pos_sale",
            "bill_id": bill_id,
            "branch_id": payload.branch_id,
            "terminal_id": payload.terminal_id,
            "loyalty_id": bill_doc["loyalty_id"],
            "sku": li["sku"],
            "quantity": li["quantity"],
            "revenue": li["line_total"],
            "timestamp": ts,
        }
        pos_telemetry_col().insert_one({**evt, "created_at": now})
        publish_pos_event(evt)

    bill_doc["created_at"] = now.isoformat()
    return {"status": "billed", "bill": bill_doc}


@router.get("/bills")
def list_pos_bills(
    limit: int = 20,
    staff: dict = Depends(require_roles("cashier", "floor_manager", "supply_chain_director")),
):
    query = {} if staff["role"] == "supply_chain_director" else {"branch_id": staff.get("branch_id", "BRANCH_01")}
    docs = list(pos_bills_col().find(query).sort("created_at", -1).limit(min(limit, 100)))
    for d in docs:
        if isinstance(d.get("created_at"), datetime):
            d["created_at"] = d["created_at"].isoformat()
    return {"bills": docs}
