from datetime import datetime
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from backend.db import products_col

router = APIRouter(prefix="/api/v1", tags=["Catalog"])
ASSETS_DIR = Path(__file__).resolve().parents[2] / "storefront" / "public" / "assets"


def _resolve_local_image(sku: str) -> str:
    for ext in (".jpg", ".jpeg", ".png", ".webp", ".svg"):
        if (ASSETS_DIR / f"{sku}{ext}").exists():
            return f"/product-assets/{sku}{ext}"
    return "/product-assets/hero-basket.jpg"


def _iso(val):
    if isinstance(val, datetime):
        return val.isoformat()
    return val


def _clean_barcode(val) -> str:
    if val is None:
        return ""
    if isinstance(val, float):
        return str(int(val)) if val.is_integer() else str(val)
    return str(val).strip()


def serialize_product(doc: dict) -> dict:
    pricing = doc.get("pricing", {})
    inventory = doc.get("inventory", {})
    meta = doc.get("online_metadata", {})

    mrp = float(pricing.get("mrp", 0))
    online_price = float(pricing.get("online_price", mrp))
    markdown_pct = float(pricing.get("active_markdown_pct", 0))
    effective_price = round(online_price * (1.0 - markdown_pct / 100.0), 2)

    warehouse_stock = int(inventory.get("warehouse_stock", 0))
    shelf_stock = int(inventory.get("shelf_stock", 0))
    reserved_online = int(inventory.get("reserved_online", 0))
    available_stock = max(0, warehouse_stock - reserved_online)

    sku = str(doc.get("_id"))

    return {
        "sku": sku,
        "barcode": _clean_barcode(doc.get("barcode")),
        "name": str(doc.get("name") or ""),
        "brand": str(doc.get("brand") or ""),
        "category": str(doc.get("category") or "General"),
        "sub_category": str(doc.get("sub_category") or ""),
        "description": str(doc.get("description") or ""),
        "unit": str(doc.get("unit") or ""),
        "is_perishable": bool(doc.get("is_perishable", False)),
        "expiry_date": _iso(doc.get("expiry_date")),
        "status": doc.get("status", "ACTIVE"),
        "pricing": {
            "mrp": mrp,
            "online_price": online_price,
            "active_markdown_pct": markdown_pct,
            "effective_price": effective_price,
            "tax_rate_pct": float(pricing.get("tax_rate_pct", 0)),
        },
        "inventory": {
            "warehouse_stock": warehouse_stock,
            "shelf_stock": shelf_stock,
            "shelf_location": inventory.get("shelf_location", ""),
            "reserved_online": reserved_online,
            "reorder_level": int(inventory.get("reorder_level", 10)),
            "available_stock": available_stock,
            "in_stock": available_stock > 0,
        },
        "online_metadata": {
            "images": meta.get("images", []),
            "local_image": _resolve_local_image(sku),
            "search_keywords": meta.get("search_keywords", []),
            "ratings_avg": float(meta.get("ratings_avg", 4.5)),
            "reviews_count": int(meta.get("reviews_count", 0)),
        },
    }


@router.get("/products")
def list_products(
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    deals_only: bool = Query(default=False),
    sort: str = Query(default="featured"),
):
    query = {"status": "ACTIVE"}

    if category and category.lower() not in ("all", "all categories"):
        query["category"] = {"$regex": f"^{category}$", "$options": "i"}

    if deals_only:
        query["pricing.active_markdown_pct"] = {"$gt": 0}

    if search and search.strip():
        term = search.strip()
        query["$or"] = [
            {"name": {"$regex": term, "$options": "i"}},
            {"brand": {"$regex": term, "$options": "i"}},
            {"category": {"$regex": term, "$options": "i"}},
            {"sub_category": {"$regex": term, "$options": "i"}},
            {"description": {"$regex": term, "$options": "i"}},
            {"online_metadata.search_keywords": {"$regex": term, "$options": "i"}},
        ]

    docs = list(products_col().find(query))
    items = [serialize_product(d) for d in docs]

    if sort == "price_asc":
        items.sort(key=lambda x: x["pricing"]["effective_price"])
    elif sort == "price_desc":
        items.sort(key=lambda x: x["pricing"]["effective_price"], reverse=True)
    elif sort == "discount":
        items.sort(key=lambda x: x["pricing"]["active_markdown_pct"], reverse=True)
    elif sort == "rating":
        items.sort(key=lambda x: x["online_metadata"]["ratings_avg"], reverse=True)
    else:
        # Featured: discounted items first, then by rating
        items.sort(
            key=lambda x: (
                x["pricing"]["active_markdown_pct"] > 0,
                x["online_metadata"]["ratings_avg"],
            ),
            reverse=True,
        )

    return {"count": len(items), "products": items}


@router.get("/categories")
def list_categories():
    pipeline = [
        {"$match": {"status": "ACTIVE"}},
        {
            "$group": {
                "_id": "$category",
                "count": {"$sum": 1},
                "sample_sku": {"$first": "$_id"},
            }
        },
        {"$sort": {"_id": 1}},
    ]
    rows = list(products_col().aggregate(pipeline))
    categories = [
        {
            "name": r["_id"],
            "count": r["count"],
            "sample_sku": r["sample_sku"],
            "image": _resolve_local_image(str(r["sample_sku"])),
        }
        for r in rows
    ]
    return {"count": len(categories), "categories": categories}


@router.get("/products/{sku}")
def get_product(sku: str):
    doc = products_col().find_one({"_id": sku})
    if not doc:
        raise HTTPException(status_code=404, detail=f"Product '{sku}' not found")
    return serialize_product(doc)
