from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


ExamCommissionType = Literal[
    "Sorumluluk Sınavı",
    "MTAL Beceri Sınavı",
    "Kalfalık / Ustalık Sınavı",
    "Tek Ders / Yükseltme Sınavı",
    "MEB Merkezi Sınav (LGS/İOKBS)",
    "Diğer Sınav Görevi",
]


class ExamCommissionCreate(BaseModel):
    term_id: int
    teacher_id: int
    exam_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    exam_type: ExamCommissionType = "Sorumluluk Sınavı"
    exam_name: str = Field(..., min_length=2, max_length=150)
    role: str = Field(default="Komisyon Üyesi", min_length=2, max_length=40)
    hours: int = Field(default=5, ge=1, le=20)


class ExamCommissionBulkCreate(BaseModel):
    term_id: int
    teacher_ids: list[int] = Field(..., min_length=1)
    exam_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    exam_type: ExamCommissionType = "Sorumluluk Sınavı"
    exam_name: str = Field(..., min_length=2, max_length=150)
    role: str = Field(default="Komisyon Üyesi", min_length=2, max_length=40)
    hours: int = Field(default=5, ge=1, le=20)


class ExamCommissionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term_id: int
    teacher_id: int
    teacher_name: str
    exam_date: str
    exam_type: str
    exam_name: str
    role: str
    hours: int


class EkDersCalculateRequest(BaseModel):
    term_id: int
    year: int = Field(..., ge=2020, le=2100)
    month: int = Field(..., ge=1, le=12)


class EkDersOverrideRequest(BaseModel):
    field: str
    value: int = Field(..., ge=0, le=300)


class EkDersMonthlyRead(BaseModel):
    id: int
    term_id: int
    year: int
    month: int
    teacher_id: int
    teacher_name: str
    teacher_branch: str
    cadre_type: str
    education_level: str
    is_finalized: bool
    daily_hours: dict[str, int]
    gunduz_101: int
    gece_102: int
    hazirlik_planlama: int
    seflik: int
    koordinatorluk: int
    nobet: int
    ikame: int
    rehberlik_kulup: int
    dyk: int
    egzersiz: int
    sinav_gorevi: int
    btr_rehber_sabit: int
    yl_dr_esas_saat: int
    yl_dr_bonus_pct: int
    sgk_days: int
    total_hours: int
    manual_overrides: dict[str, int]
