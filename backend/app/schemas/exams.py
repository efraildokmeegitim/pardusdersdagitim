from pydantic import BaseModel, ConfigDict, Field


class ExamCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=2, max_length=150)
    exam_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    period: int = Field(default=1, ge=1, le=14)
    notes: str | None = None


class ExamRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term_id: int
    name: str
    exam_date: str
    period: int
    notes: str | None


class ExamRoomCreate(BaseModel):
    room_id: int | None = None
    room_name: str = Field(..., min_length=1, max_length=120)
    rows: int = Field(default=5, ge=1, le=15)
    cols: int = Field(default=6, ge=1, le=15)
    capacity: int = Field(default=30, ge=1, le=200)


class ExamRoomRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    exam_id: int
    room_id: int | None
    room_name: str
    rows: int
    cols: int
    capacity: int


class ExamSeatDetail(BaseModel):
    seat_no: int
    seat_row: int
    seat_col: int
    student_id: int
    student_no: str
    full_name: str
    class_name: str
    grade_level: int


class ExamProctorDetail(BaseModel):
    teacher_id: int
    teacher_name: str
    role: str


class ExamRoomDetail(BaseModel):
    id: int
    room_name: str
    rows: int
    cols: int
    capacity: int
    seats: list[ExamSeatDetail]
    proctors: list[ExamProctorDetail]


class ExamDetailResponse(BaseModel):
    exam: ExamRead
    student_count: int
    rooms: list[ExamRoomDetail]


class ExamGenerateRequest(BaseModel):
    proctors_per_room: int = Field(default=1, ge=1, le=3)


class ExamGenerateResponse(BaseModel):
    placed_count: int
    unplaced_count: int
    same_grade_adjacent_count: int
    proctors_assigned: int
