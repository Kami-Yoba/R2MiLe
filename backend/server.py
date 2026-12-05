import asyncio
import logging
from contextlib import suppress
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

from fastapi import FastAPI  # noqa: E402
from pymongo import ASCENDING, DESCENDING, IndexModel  # noqa: E402
from starlette.middleware.cors import CORSMiddleware  # noqa: E402

try:
    from backend.clerk_auth import clerk_router
except ModuleNotFoundError:
    from clerk_auth import clerk_router

import sys  # noqa: E402
sys.path.insert(0, str(Path(__file__).parent))

from core import db, client, get_rates  # noqa: E402
from seed import seed  # noqa: E402
import trade, payments, supplier, admin, files, geo  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "products": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                 IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created")],
    "suppliers": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("user_id", ASCENDING)], name="user_id")],
    "orders": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("buyer_id", ASCENDING)], name="buyer"),
               IndexModel([("supplier_id", ASCENDING)], name="supplier")],
    "payments": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("order_id", ASCENDING)], name="order"),
                 IndexModel([("reference", ASCENDING)], name="reference")],
    "ledger": [IndexModel([("event_key", ASCENDING), ("line", ASCENDING)], name="event_line", unique=True),
               IndexModel([("order_id", ASCENDING)], name="order")],
    "bank_receipts": [IndexModel([("bank_txn_id", ASCENDING)], name="bank_txn", unique=True)],
    "rfqs": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("buyer_id", ASCENDING)], name="buyer")],
    "quotes": [IndexModel([("rfq_id", ASCENDING)], name="rfq")],
    "messages": [IndexModel([("thread", ASCENDING), ("created_at", ASCENDING)], name="thread")],
    "notifications": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user")],
    "markets": [IndexModel([("code", ASCENDING)], name="code", unique=True)],
    "files": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("owner_id", ASCENDING)], name="owner")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI(title="R2MiLe API")
app.include_router(clerk_router)
for r in (trade.router, payments.router, supplier.router, admin.router, files.router, geo.router):
    app.include_router(r)


@app.get("/api/")
async def root():
    return {"service": "R2MiLe", "ok": True}


app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origin_regex=".*",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    await seed()
    app.state.index_task = asyncio.create_task(ensure_indexes())
    with suppress(Exception):
        await get_rates()
    try:
        files.init_storage()
    except Exception as exc:
        logger.error("Storage init failed: %s", exc)


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
