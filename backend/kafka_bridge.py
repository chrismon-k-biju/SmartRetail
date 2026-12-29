import json
import os
import time
from typing import Any, Dict

KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "localhost:9092")
CLICKSTREAM_TOPIC = os.getenv("KAFKA_CLICKSTREAM_TOPIC", "clickstream-events")
POS_TOPIC = os.getenv("KAFKA_POS_TOPIC", "pos-telemetry")

_producer = None
_last_attempt = 0.0
_RETRY_COOLDOWN_SEC = 30.0


def _get_producer():
    global _producer, _last_attempt
    if _producer is not None:
        return _producer
    now = time.time()
    if now - _last_attempt < _RETRY_COOLDOWN_SEC:
        return None
    _last_attempt = now
    try:
        from kafka import KafkaProducer

        _producer = KafkaProducer(
            bootstrap_servers=[KAFKA_BOOTSTRAP],
            value_serializer=lambda v: json.dumps(v).encode("utf-8"),
            request_timeout_ms=1500,
            max_block_ms=1500,
        )
    except Exception:
        _producer = None
    return _producer


def publish_clickstream(event: Dict[str, Any]) -> bool:
    """Publish a clickstream event to Kafka without blocking storefront requests."""
    producer = _get_producer()
    if producer is None:
        return False
    try:
        producer.send(CLICKSTREAM_TOPIC, value=event)
        return True
    except Exception:
        return False


def publish_pos_event(event: Dict[str, Any]) -> bool:
    """Publish an offline POS telemetry event to Kafka without blocking billing."""
    producer = _get_producer()
    if producer is None:
        return False
    try:
        producer.send(POS_TOPIC, value=event)
        return True
    except Exception:
        return False
