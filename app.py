from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

from backend.routes.products import router as products_router
from backend.routes.orders import router as orders_router
from backend.routes.auth import router as auth_router
from backend.routes.events import router as events_router
from backend.routes.pos import router as pos_router
from backend.routes.analytics import router as analytics_router
from backend.routes.cart import router as cart_router

app = FastAPI(title="SmartRetail Decision Engine & FreshMart Storefront API", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://localhost:8000",
        "*",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(products_router)
app.include_router(orders_router)
app.include_router(auth_router)
app.include_router(events_router)
app.include_router(pos_router)
app.include_router(analytics_router)
app.include_router(cart_router)


@app.get("/api/v1/health")
def health():
    return {"status": "SmartRetail Engine Active", "version": "1.1.0"}


@app.get("/api/v1/forecast")
def get_forecast():
    # Sample 14-day forecast data (retained for existing dashboard compatibility)
    return {
        "status": "success",
        "14_day_demand_forecast": [120, 115, 130, 140, 150, 160, 145, 135, 125, 110, 105, 115, 130, 140],
    }


# Always serve product & marketing images live from storefront/public/assets
# so newly added SKU images appear immediately without rebuilding Vite
PUBLIC_ASSETS_DIR = Path(__file__).parent / "storefront" / "public" / "assets"
if PUBLIC_ASSETS_DIR.exists():
    app.mount("/product-assets", StaticFiles(directory=str(PUBLIC_ASSETS_DIR)), name="product-assets")

# Serve built React storefront if present
DIST_DIR = Path(__file__).parent / "storefront" / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="storefront")
else:
    @app.get("/")
    def home():
        return {"status": "SmartRetail Engine Active", "version": "1.1.0"}


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
