import os
from pymongo import MongoClient

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/smartretail_db")
DB_NAME = os.getenv("MONGO_DB_NAME", "smartretail_db")

_client = None


def get_client() -> MongoClient:
    global _client
    if _client is None:
        _client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
    return _client


def get_db():
    return get_client()[DB_NAME]


def products_col():
    return get_db()["products"]


def orders_col():
    return get_db()["orders"]


def users_col():
    return get_db()["users"]


def events_col():
    return get_db()["clickstream_events"]


def newsletter_col():
    return get_db()["newsletter_subscribers"]


def pos_bills_col():
    return get_db()["pos_bills"]


def pos_telemetry_col():
    return get_db()["pos_telemetry"]


def audit_col():
    return get_db()["rbac_audit_logs"]


def user_carts_col():
    return get_db()["user_carts"]


def password_resets_col():
    return get_db()["password_resets"]
