from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.database import init_db
from app.routers.bell import router as bell_router
from app.routers.courses import router as courses_router
from app.routers.definitions import router as definitions_router
from app.routers.responsibility import router as responsibility_router
from app.routers.smart import router as smart_router
from app.routers.duty import router as duty_router
from app.routers.ekders import router as ekders_router
from app.routers.exams import router as exams_router
from app.routers.health import router as health_router
from app.routers.ibe import router as ibe_router
from app.routers.imports import router as imports_router
from app.routers.kiosk_auth import router as kiosk_auth_router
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
    description="PARS — Pardus Akıllı Okul Yönetim Sistemi Yerel API",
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
app.include_router(exams_router)
app.include_router(ibe_router)
app.include_router(kiosk_auth_router)
app.include_router(courses_router)
app.include_router(responsibility_router)
app.include_router(smart_router)
app.include_router(bell_router)


def _mount_frontend(application: FastAPI, dist_dir: Path) -> None:
    index_file = dist_dir / "index.html"
    if not index_file.exists():
        return

    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        application.mount(
            "/assets", StaticFiles(directory=str(assets_dir)), name="assets"
        )

    dist_resolved = dist_dir.resolve()

    @application.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="Bulunamadı")

        candidate = (dist_dir / full_path).resolve()
        if (
            full_path
            and candidate.is_file()
            and str(candidate).startswith(str(dist_resolved))
        ):
            return FileResponse(candidate)
        return FileResponse(index_file)


_mount_frontend(app, settings.frontend_dist_dir)
