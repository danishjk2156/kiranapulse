from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.routers.ingest import APIError
from app.routers.ingest import router as ingest_router
from app.routers.khata import router as khata_router
from app.routers.mesh import router as mesh_router
from app.routers.orders import router as orders_router
from app.routers.webhooks import router as webhooks_router

app = FastAPI(
    title="KiranaPulse API",
    version="0.1.0",
    description="KiranaPulse: The Kirana Mesh backend API",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(APIError)
async def api_error_handler(_request: Request, exc: APIError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error_code": exc.error_code,
            "message": exc.message,
            "details": exc.details,
        },
    )


app.include_router(ingest_router, prefix="/api/v1")
app.include_router(orders_router, prefix="/api/v1")
app.include_router(khata_router, prefix="/api/v1")
app.include_router(mesh_router, prefix="/api/v1")
app.include_router(webhooks_router, prefix="/api/v1")


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "kiranapulse-api"}
