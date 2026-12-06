from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db
from app.routers.definitions import router as definitions_router
from app.routers.duty import router as duty_router
from app.routers.ekders import router as ekders_router
from app.routers.health import router as health_router
from app.routers.imports import router as imports_router
from app.routers.leaves import router as leaves_router
from app.routers.reports import router as reports_router
from app.routers.terms import router as terms_router
from app.routers.timetable import router as timetable_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description="Pardus Okul Yönetim Sistemi (POYS) Yerel API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(terms_router)
app.include_router(definitions_router)
app.include_router(imports_router)
app.include_router(timetable_router)
app.include_router(duty_router)
app.include_router(leaves_router)
app.include_router(ekders_router)
app.include_router(reports_router)
