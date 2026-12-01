from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


# ---- Auth ----

# The classes the signup form offers. A class decides which papers a student
# can sit, so it must be one of these rather than free text.
CLASSES = [f"Class {n}" for n in range(1, 13)]


def _lower(email: str) -> str:
    # EmailStr only normalises the domain; "A@x.com" and "a@x.com" must be one account.
    return email.strip().lower()


class StudentSignupRequest(BaseModel):
    email: EmailStr
    # bcrypt only reads the first 72 bytes, so longer passwords are rejected
    # rather than silently truncated.
    password: str = Field(min_length=8, max_length=72)
    student_name: str = Field(min_length=1, max_length=100)
    student_id: str = Field(min_length=1, max_length=40)
    grade_level: str = Field(min_length=1, max_length=40)
    signup_code: str = Field(default="", max_length=100)
    # The student accepted the privacy notice shown on the signup form.
    consent: bool = False

    _email = field_validator("email", mode="after")(lambda cls, v: _lower(v))

    @field_validator("grade_level")
    @classmethod
    def _known_class(cls, v: str) -> str:
        v = v.strip()
        if v not in CLASSES:
            raise ValueError("Choose a class from the list")
        return v

    @field_validator("password")
    @classmethod
    def _password_bytes(cls, v: str) -> str:
        if len(v.encode()) > 72:
            raise ValueError("Password is too long")
        return v

    @field_validator("student_name", "student_id", "grade_level")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("This field cannot be blank")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)

    _email = field_validator("email", mode="after")(lambda cls, v: _lower(v))


class AdminLoginRequest(BaseModel):
    passkey: str = Field(max_length=200)


class CognifyLoginRequest(BaseModel):
    access_token: str = Field(max_length=4096)


class UserOut(BaseModel):
    role: str = "student"
    email: str | None = None
    studentName: str | None = None
    studentId: str | None = None
    gradeLevel: str | None = None
    adminName: str | None = None
    owner: bool = False
    mustChangePassword: bool = False
    avatar: str | None = None


class AuthConfig(BaseModel):
    signupCodeRequired: bool


class TokenResponse(BaseModel):
    token: str
    user: UserOut


# ---- Papers ----

class QuestionIn(BaseModel):
    text: str = Field(max_length=4000)
    points: int = Field(default=10, ge=1, le=100)
    keywords: list[str] = Field(default=[], max_length=50)
    acceptedAnswers: list[str] = Field(default=[], max_length=20)
    topicTag: str = Field(default="General Knowledge", max_length=100)

    @field_validator("keywords", "acceptedAnswers")
    @classmethod
    def _short_items(cls, v: list[str]) -> list[str]:
        if any(len(x) > 4000 for x in v):
            raise ValueError("An entry is too long")
        return v


class GradeResult(BaseModel):
    status: str
    score: int
    maxScore: int
    confidence: float
    feedback: str
    # The matched/missing keyword lists are the answer key, so they stay on the
    # server (grading.py still computes them) and are not part of this response.
    topicTag: str
    # Set when NOAH asks one more question before moving on.
    followUp: str | None = None


class PaperCreate(BaseModel):
    id: str | None = Field(default=None, max_length=64)
    subjectId: str | None = Field(default=None, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    gradeLevel: str = Field(min_length=1, max_length=40)
    active: bool = True
    durationMinutes: int = Field(default=10, ge=1, le=600)
    timeLimitMinutes: int | None = Field(default=None, ge=1, le=600)
    practice: bool = False
    language: Literal["en", "hi"] = "en"  # the language NOAH asks, listens and grades in
    opensAt: datetime | None = None
    closesAt: datetime | None = None
    questions: list[QuestionIn] = Field(max_length=200)

    @field_validator("opensAt", "closesAt")
    @classmethod
    def _utc(cls, v: datetime | None) -> datetime | None:
        # Stored as naive UTC, like every other time in the database.
        if v is None or v.tzinfo is None:
            return v
        return v.astimezone(timezone.utc).replace(tzinfo=None)

    @model_validator(mode="after")
    def _window(self):
        if self.opensAt and self.closesAt and self.closesAt <= self.opensAt:
            raise ValueError("The closing time must be after the opening time")
        return self


class PaperOut(BaseModel):
    id: str
    subjectId: str | None = None
    title: str
    gradeLevel: str
    active: bool
    durationMinutes: int
    timeLimitMinutes: int | None = None
    practice: bool = False
    language: str = "en"
    opensAt: str | None = None  # ISO 8601 UTC
    closesAt: str | None = None
    questions: list[dict]
    questionCount: int

    model_config = ConfigDict(from_attributes=True)


# ---- Results ----

class StudentOut(BaseModel):
    userId: str
    studentId: str
    studentName: str
    gradeLevel: str


class ResultOut(BaseModel):
    id: str
    studentId: str
    studentName: str
    gradeLevel: str
    subjectId: str | None = None
    testTitle: str
    date: str
    score: int
    maxScore: int
    correctCount: int
    partialCount: int
    wrongCount: int
    strugglingTopics: list[str]
    pronunciationNote: str | None = None
    status: str
    practice: bool = False  # a practice sitting: shown to the student, never stored as a result
    # Some answers were graded by the keyword matcher because Gemini failed.
    fallbackGraded: bool = False
    # How many things the exam page flagged during the sitting (teachers only).
    integrityFlags: int = 0

    model_config = ConfigDict(from_attributes=True)


# ---- Exam attempts ----

class AttemptStart(BaseModel):
    paperId: str


class AttemptOut(BaseModel):
    attemptId: str
    questionCount: int
    questions: list[dict]  # student-safe fields only
    secondsLeft: int


class AttemptGradeRequest(BaseModel):
    # Capped so a single request can't push an arbitrarily large prompt at the
    # grader (LLM cost) — a spoken answer is nowhere near this long.
    transcript: str = Field(max_length=4000)
    retryCount: int = Field(default=0, ge=0, le=10)
    # The browser's speech recogniser's own score for a spoken answer; absent for typed ones.
    sttConfidence: float | None = Field(default=None, ge=0, le=1)


class FollowUpRequest(BaseModel):
    transcript: str = Field(max_length=4000)
    sttConfidence: float | None = Field(default=None, ge=0, le=1)


class AttemptStatusOut(BaseModel):
    attemptedPaperIds: list[str]
    approvedPaperIds: list[str]


class PaperAttemptOut(BaseModel):
    paperId: str
    paperTitle: str
    attempts: int
    approved: bool
    practice: bool = False  # practice sittings: counted, never locked


class AnswerReviewOut(BaseModel):
    questionIndex: int
    questionText: str | None = None
    transcript: str | None = None
    feedback: str | None = None
    topicTag: str
    status: str
    score: int
    maxScore: int
    followUpQuestion: str | None = None
    followUpTranscript: str | None = None
    scoreBeforeFollowUp: int | None = None  # set when the follow-up raised the grade
    # Set only when a teacher changed the grade.
    originalScore: int | None = None
    overrideReason: str | None = None
    overrideBy: str | None = None
    # Admin only.
    grader: str | None = None
    confidence: float | None = None
    sttConfidence: float | None = None


class AnswerOverride(BaseModel):
    score: int = Field(ge=0)
    reason: str = Field(min_length=3, max_length=500)


class AttemptEventIn(BaseModel):
    kind: Literal["fullscreen_exit", "tab_hidden", "paste"]
    questionIndex: int | None = Field(default=None, ge=0, le=1000)


class AttemptEventOut(BaseModel):
    kind: str
    questionIndex: int | None = None
    at: str


class TeacherLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)

    _email = field_validator("email", mode="after")(lambda cls, v: _lower(v))


class TeacherCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    _email = field_validator("email", mode="after")(lambda cls, v: _lower(v))

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name cannot be blank")
        return v


class TeacherOut(BaseModel):
    id: str
    name: str
    email: str


class AuditOut(BaseModel):
    actor: str
    action: str
    target: str
    at: str


class PasswordChange(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(min_length=8, max_length=72)


class AvatarIn(BaseModel):
    # None removes the picture.
    avatar: str | None = Field(default=None, max_length=100_000, pattern=r"^data:image/jpeg;base64,[A-Za-z0-9+/=]+$")


class TemporaryPasswordOut(BaseModel):
    temporaryPassword: str


class QuestionStat(BaseModel):
    index: int
    text: str | None = None
    topicTag: str
    answers: int
    averagePercent: int
    correct: int
    partial: int
    incorrect: int
    timedOut: int


class TopicStat(BaseModel):
    topicTag: str
    answers: int
    averagePercent: int


class PaperAnalyticsOut(BaseModel):
    paperTitle: str
    sittings: int
    averagePercent: int | None = None
    questions: list[QuestionStat]
    topics: list[TopicStat]


class ResultsTotal(BaseModel):
    total: int
    shown: int
