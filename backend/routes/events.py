import time
from datetime import datetime, timezone
from typing import Any, Dict, Optional
from fastapi import APIRouter, Header
from pydantic import BaseModel, Field
from backend.db import events_col, newsletter_col
from backend.kafka_bridge import publish_clickstream
from backend.routes.auth import decode_optional_user

router = APIRouter(prefix="/api/v1", tags=["Events"])


class ClickstreamEventRequest(BaseModel):
    session_id: str
    sku: Optional[str] = "STOREFRONT"
    event_type: str
    dwell_time_seconds: int = Field(default=0, ge=0)
    query: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None


class NewsletterRequest(BaseModel):
    email: str = Field(min_length=4)


@router.post("/events/clickstream")
def ingest_clickstream(
    payload: ClickstreamEventRequest,
    authorization: Optional[str] = Header(default=None),
):
    user = decode_optional_user(authorization)
    event = {
        "session_id": payload.session_id,
        "user_email": user["email"].lower() if user else None,
        "sku": payload.sku or "STOREFRONT",
        "event_type": payload.event_type,
        "dwell_time_seconds": payload.dwell_time_seconds,
        "query": payload.query,
        "metadata": payload.metadata or {},
        "timestamp": time.time(),
    }
    events_col().insert_one({**event, "created_at": datetime.now(timezone.utc)})
    kafka_published = publish_clickstream(event)
    return {"status": "recorded", "kafka_published": kafka_published}


@router.post("/newsletter")
def subscribe_newsletter(payload: NewsletterRequest):
    email = payload.email.strip().lower()
    newsletter_col().update_one(
        {"email": email},
        {"$setOnInsert": {"email": email, "subscribed_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    return {"status": "subscribed", "email": email}
