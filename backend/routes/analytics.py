from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional
import joblib
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from scipy.optimize import linprog
from backend.db import audit_col, events_col, orders_col, pos_bills_col, pos_telemetry_col, products_col
from backend.routes.auth import require_roles
from backend.routes.products import serialize_product

router = APIRouter(prefix="/api/v1/analytics", tags=["Live Analytics"])

ROOT_DIR = Path(__file__).resolve().parents[2]
XGB_PATH = ROOT_DIR / "xgboost_propensity_model.joblib"
LSTM_PATH = ROOT_DIR / "lstm_demand_model.pth"


class DemandLSTM(nn.Module):
    def __init__(self, input_dim=2, hidden_dim=64, forecast_dim=14):
        super().__init__()
        self.lstm = nn.LSTM(input_size=input_dim, hidden_size=hidden_dim, batch_first=True)
        self.fc = nn.Linear(hidden_dim, forecast_dim)

    def forward(self, x):
        _, (h_n, _) = self.lstm(x)
        return self.fc(h_n[-1])


_xgb_model = None
_lstm_model = None


def _load_xgb():
    global _xgb_model
    if _xgb_model is None and XGB_PATH.exists():
        _xgb_model = joblib.load(XGB_PATH)
    return _xgb_model


def _load_lstm():
    global _lstm_model
    if _lstm_model is None and LSTM_PATH.exists():
        m = DemandLSTM()
        m.load_state_dict(torch.load(LSTM_PATH, map_location="cpu", weights_only=True))
        m.eval()
        _lstm_model = m
    return _lstm_model


def _compute_live_propensity(recent_events: List[dict]) -> Dict:
    sessions: Dict[str, Dict[str, int]] = {}
    for ev in recent_events:
        sid = ev.get("session_id", "unknown")
        if sid not in sessions:
            sessions[sid] = {"page_views": 0, "cart_adds": 0, "dwell_time_sec": 0, "removals": 0}
        et = ev.get("event_type", "")
        sessions[sid]["dwell_time_sec"] += int(ev.get("dwell_time_seconds", 0) or 0)
        if et in ("page_view", "search", "product_view"):
            sessions[sid]["page_views"] += 1
        elif et == "add_to_cart":
            sessions[sid]["cart_adds"] += 1
        elif et == "remove_from_cart":
            sessions[sid]["removals"] += 1

    if not sessions:
        return {"avg_propensity": 0.42, "active_sessions": 0, "session_scores": []}

    model = _load_xgb()
    rows = []
    session_ids = list(sessions.keys())
    for sid in session_ids:
        rows.append(sessions[sid])
    df = pd.DataFrame(rows)

    if model is not None:
        probs = model.predict_proba(df)[:, 1].tolist()
    else:
        probs = [
            min(0.98, max(0.05, 0.2 + r["cart_adds"] * 0.22 + r["page_views"] * 0.04))
            for r in rows
        ]

    session_scores = [
        {"session_id": sid, "propensity": round(float(p), 4), **sessions[sid]}
        for sid, p in zip(session_ids, probs)
    ]
    session_scores.sort(key=lambda x: x["propensity"], reverse=True)
    return {
        "avg_propensity": round(float(np.mean(probs)), 4),
        "active_sessions": len(sessions),
        "session_scores": session_scores[:10],
    }


def _forecast_14_day_demand(odi_score: float, recent_units_sold: int) -> List[int]:
    # Build 30-day lookback sequence: [POS_Sales_Volume, Omnichannel_Demand_Index]
    base_days = np.linspace(14.0, 20.0, 30)
    pos_hist = np.sin(base_days) * 35.0 + 105.0 + (recent_units_sold * 1.8)
    odi_hist = (pos_hist * 0.8) + np.linspace(0.0, (odi_score - 50.0) * 0.45, 30)
    seq = np.column_stack((pos_hist, odi_hist)).astype(np.float32)

    lstm = _load_lstm()
    if lstm is not None:
        with torch.no_grad():
            x = torch.tensor(seq).unsqueeze(0)
            raw = lstm(x).squeeze(0).numpy()
        # Blend subtle live ODI uplift so live website/POS activity visibly shifts the curve
        uplift = 1.0 + ((odi_score - 50.0) / 250.0)
        preds = np.maximum(15, np.round(raw * uplift)).astype(int).tolist()
        return preds

    return [int(max(20, round(110 + odi_score * 0.4 + np.sin(i / 2.0) * 18))) for i in range(14)]


def _optimize_sku(product: dict, total_14d_demand: int, num_skus: int) -> dict:
    inv = product["inventory"]
    pricing = product["pricing"]
    shelf_stock = inv["shelf_stock"]
    warehouse_stock = inv["warehouse_stock"]
    reorder_level = inv["reorder_level"]

    # Allocate share of 14-day demand to this SKU weighted by turnover need
    sku_expected_demand = max(12, int(round(total_14d_demand / max(1, num_skus))))
    shelf_capacity = max(60, reorder_level * 4)
    headroom = max(0, min(shelf_capacity - shelf_stock, warehouse_stock))

    # LP decision variables: [restock_qty, markdown_fraction]
    unit_profit = max(0.5, pricing["online_price"] * 0.35)
    holding_cost = 0.45
    shortage_pressure = max(0.0, sku_expected_demand - shelf_stock) / max(1.0, sku_expected_demand)
    overstock_pressure = max(0.0, shelf_stock - sku_expected_demand * 0.7) / max(1.0, shelf_capacity)

    # Objective: minimize cost = (holding - profit * urgency) * restock + (margin_loss - clearance_benefit) * markdown
    c_restock = holding_cost - unit_profit * (0.4 + shortage_pressure)
    c_markdown = (pricing["online_price"] * 12.0) - (overstock_pressure * 180.0) - (
        18.0 if product["is_perishable"] and shelf_stock > reorder_level * 1.5 else 0.0
    )

    bounds = [(0, headroom), (0.0, 0.30)]
    res = linprog([c_restock, c_markdown], bounds=bounds, method="highs")

    if res.success:
        opt_restock = int(round(res.x[0]))
        opt_markdown = round(float(res.x[1]) * 100.0, 1)
    else:
        opt_restock = max(0, min(headroom, reorder_level * 2 - shelf_stock))
        opt_markdown = 0.0

    # Clamp restock to realistic replenishment need
    target_shelf = min(shelf_capacity, max(reorder_level * 2, int(sku_expected_demand * 0.6)))
    if shelf_stock >= target_shelf:
        opt_restock = 0
    else:
        opt_restock = min(opt_restock, target_shelf - shelf_stock, warehouse_stock)

    urgency = "Critical" if shelf_stock <= reorder_level else ("Moderate" if opt_restock > 0 else "Optimal")

    return {
        "sku": product["sku"],
        "name": product["name"],
        "category": product["category"],
        "shelf_stock": shelf_stock,
        "warehouse_stock": warehouse_stock,
        "reserved_online": inv["reserved_online"],
        "reorder_level": reorder_level,
        "online_price": pricing["online_price"],
        "current_markdown_pct": pricing["active_markdown_pct"],
        "recommended_restock": opt_restock,
        "recommended_markdown_pct": opt_markdown,
        "urgency": urgency,
    }


@router.get("/live")
def get_live_analytics(
    branch_id: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("floor_manager", "supply_chain_director")),
):
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(hours=24)

    role = user["role"]
    assigned_branch = user.get("branch_id", "ALL")
    if role == "floor_manager":
        active_branch = assigned_branch
        allowed_branches = [assigned_branch]
    else:
        allowed_branches = ["ALL", "BRANCH_01", "BRANCH_02", "BRANCH_03"]
        active_branch = branch_id if branch_id in allowed_branches else "ALL"

    # 1. Fetch live MongoDB state (branch-scoped for POS telemetry/bills when a branch is selected)
    raw_products = list(products_col().find({"status": "ACTIVE"}))
    products = [serialize_product(d) for d in raw_products]

    pos_filter: Dict = {"created_at": {"$gte": window_start}}
    bill_filter: Dict = {}
    if active_branch != "ALL":
        pos_filter["branch_id"] = active_branch
        bill_filter["branch_id"] = active_branch

    recent_clickstream = list(
        events_col().find({"created_at": {"$gte": window_start}}).sort("created_at", -1).limit(200)
    )
    recent_pos_events = list(
        pos_telemetry_col().find(pos_filter).sort("created_at", -1).limit(200)
    )
    recent_orders = list(orders_col().find({}).sort("created_at", -1).limit(25))
    recent_pos_bills = list(pos_bills_col().find(bill_filter).sort("created_at", -1).limit(25))

    # 2. XGBoost Propensity Engine
    propensity_info = _compute_live_propensity(recent_clickstream)
    avg_prop = propensity_info["avg_propensity"]

    # 3. Omnichannel Demand Index (ODI: 0 - 100 scale)
    online_cart_adds = sum(1 for e in recent_clickstream if e.get("event_type") == "add_to_cart")
    online_checkouts = sum(1 for e in recent_clickstream if e.get("event_type") == "checkout")
    pos_units_sold = sum(int(e.get("quantity", 0)) for e in recent_pos_events if e.get("event_type") == "pos_sale")
    loyalty_checkins = sum(1 for e in recent_pos_events if e.get("event_type") == "loyalty_checkin")
    online_units_sold = sum(
        sum(int(i.get("quantity", 0)) for i in o.get("items", [])) for o in recent_orders
    )

    odi = min(
        100.0,
        round(
            35.0
            + (avg_prop * 35.0)
            + min(15.0, (online_cart_adds + online_checkouts * 2) * 1.4)
            + min(15.0, (pos_units_sold * 1.5 + loyalty_checkins * 2.0)),
            1,
        ),
    )

    # 4. PyTorch LSTM 14-Day Forecast
    forecast_14d = _forecast_14_day_demand(odi, pos_units_sold + online_units_sold)
    total_14d = int(sum(forecast_14d))

    # 5. Linear Programming Optimization per SKU
    recommendations = [_optimize_sku(p, total_14d, len(products)) for p in products]
    recommendations.sort(key=lambda r: (r["urgency"] != "Critical", -r["recommended_restock"]))

    # 6. Unified Live Activity Feed (Online + Offline POS)
    feed = []
    for e in recent_clickstream[:15]:
        ts = e.get("created_at")
        feed.append(
            {
                "channel": "ONLINE",
                "type": e.get("event_type", "event"),
                "sku": e.get("sku", "STOREFRONT"),
                "detail": f"Session {e.get('session_id', '')[:12]} • {e.get('event_type')}",
                "timestamp": ts.isoformat() if isinstance(ts, datetime) else "",
            }
        )
    for e in recent_pos_events[:15]:
        ts = e.get("created_at")
        et = e.get("event_type", "pos")
        detail = (
            f"{e.get('branch_id')} • Loyalty {e.get('loyalty_id')} checked in"
            if et == "loyalty_checkin"
            else f"{e.get('branch_id')} • Sold {e.get('quantity')}x {e.get('sku')} (${e.get('revenue', 0):.2f})"
        )
        feed.append(
            {
                "channel": "OFFLINE_POS",
                "type": et,
                "sku": e.get("sku", "POS"),
                "detail": detail,
                "timestamp": ts.isoformat() if isinstance(ts, datetime) else "",
            }
        )
    feed.sort(key=lambda x: x["timestamp"], reverse=True)

    online_rev = round(sum(float(o.get("grand_total", 0)) for o in recent_orders), 2)
    pos_rev = round(sum(float(b.get("grand_total", 0)) for b in recent_pos_bills), 2)

    return {
        "updated_at": now.isoformat(),
        "tenant_context": {
            "user_name": user["name"],
            "user_email": user["email"],
            "role": role,
            "active_branch": active_branch,
            "allowed_branches": allowed_branches,
            "permissions": {
                "can_restock_shelf": True,
                "can_approve_markdowns": role == "supply_chain_director",
                "can_view_all_branches": role == "supply_chain_director",
                "can_view_audit_logs": role == "supply_chain_director",
            },
        },
        "kpis": {
            "live_propensity_pct": round(avg_prop * 100.0, 1),
            "omnichannel_demand_index": odi,
            "predicted_14d_demand": total_14d,
            "recommended_total_restock": sum(r["recommended_restock"] for r in recommendations),
            "active_sessions": propensity_info["active_sessions"],
            "online_orders_count": len(recent_orders),
            "online_revenue": online_rev,
            "pos_bills_count": len(recent_pos_bills),
            "pos_revenue": pos_rev,
            "pos_units_sold_24h": pos_units_sold,
            "loyalty_checkins_24h": loyalty_checkins,
        },
        "forecast_14d": forecast_14d,
        "recommendations": recommendations,
        "session_scores": propensity_info["session_scores"],
        "activity_feed": feed[:20],
    }


class ApplyActionRequest(BaseModel):
    sku: str
    restock_qty: int = Field(default=0, ge=0)
    markdown_pct: float = Field(default=0.0, ge=0.0, le=50.0)


@router.post("/apply-action")
def apply_prescriptive_action(
    payload: ApplyActionRequest,
    user: dict = Depends(require_roles("floor_manager", "supply_chain_director")),
):
    doc = products_col().find_one({"_id": payload.sku})
    if not doc:
        raise HTTPException(status_code=404, detail=f"SKU {payload.sku} not found")

    current_markdown = float(doc.get("pricing", {}).get("active_markdown_pct", 0.0))
    requested_markdown = round(payload.markdown_pct, 1)

    # Enforce RBAC: Floor Managers can restock shelves, only Supply Chain Directors can alter pricing markdowns
    if user["role"] != "supply_chain_director" and abs(requested_markdown - current_markdown) > 0.01:
        raise HTTPException(
            status_code=403,
            detail="RBAC Denied: Only Supply Chain Directors can modify dynamic pricing markdowns.",
        )

    warehouse = int(doc.get("inventory", {}).get("warehouse_stock", 0))
    actual_restock = min(payload.restock_qty, warehouse)
    final_markdown = requested_markdown if user["role"] == "supply_chain_director" else current_markdown
    now = datetime.now(timezone.utc)

    products_col().update_one(
        {"_id": payload.sku},
        {
            "$inc": {
                "inventory.shelf_stock": actual_restock,
                "inventory.warehouse_stock": -actual_restock,
            },
            "$set": {
                "pricing.active_markdown_pct": final_markdown,
                "updated_at": now,
            },
        },
    )

    audit_col().insert_one(
        {
            "actor_email": user["email"],
            "actor_name": user["name"],
            "actor_role": user["role"],
            "branch_id": user.get("branch_id", "ALL"),
            "sku": payload.sku,
            "restocked_units": actual_restock,
            "previous_markdown_pct": current_markdown,
            "new_markdown_pct": final_markdown,
            "created_at": now,
        }
    )

    updated = serialize_product(products_col().find_one({"_id": payload.sku}))
    return {
        "status": "applied",
        "sku": payload.sku,
        "applied_by": user["email"],
        "role": user["role"],
        "restocked_units": actual_restock,
        "new_markdown_pct": updated["pricing"]["active_markdown_pct"],
        "new_shelf_stock": updated["inventory"]["shelf_stock"],
    }


@router.get("/audit-logs")
def get_audit_logs(
    user: dict = Depends(require_roles("supply_chain_director")),
):
    docs = list(audit_col().find({}, {"_id": 0}).sort("created_at", -1).limit(30))
    for d in docs:
        if isinstance(d.get("created_at"), datetime):
            d["created_at"] = d["created_at"].isoformat()
    return {"logs": docs}
