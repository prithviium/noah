import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, func
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    # naive UTC, to match the DB columns
    return datetime.now(timezone.utc).replace(tzinfo=None)


def gen_id() -> str:
    return uuid.uuid4().hex


class User(Base):
    __tablename__ = "users"
    # Emails are stored lowercase; this also catches rows created before that.
    # A student ID is unique within a class, so nobody can register under
    # someone else's ID and be mistaken for them in the admin views.
    __table_args__ = (
        Index("uq_users_email_lower", func.lower(Column("email")), unique=True),
        Index("uq_users_class_student_id", Column("grade_level"), func.lower(Column("student_id")), unique=True),
    )

    id = Column(String, primary_key=True, default=gen_id)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    student_name = Column(String, nullable=False)
    student_id = Column(String, nullable=False)
    grade_level = Column(String, nullable=False)
    created_at = Column(DateTime, default=utcnow)
    # When the student accepted the privacy notice at signup. Null for accounts made before it existed.
    consent_at = Column(DateTime, nullable=True)
    # Set when a teacher issues a temporary password; cleared when the student picks their own.
    must_change_password = Column(Boolean, nullable=True, default=False)
    # Profile picture as a small JPEG data URL (the browser shrinks it before upload).
    avatar = Column(Text, nullable=True)

    results = relationship("Result", back_populates="student", cascade="all, delete-orphan")


class Teacher(Base):
    """A named staff login. The ADMIN_PASSKEY still works as the owner, who
    is the only one who can add or remove teachers."""
    __tablename__ = "teachers"
    __table_args__ = (Index("uq_teachers_email_lower", func.lower(Column("email")), unique=True),)

    id = Column(String, primary_key=True, default=gen_id)
    email = Column(String, nullable=False)
    name = Column(String, nullable=False)
    hashed_password = Column(String, nullable=False)
    created_at = Column(DateTime, default=utcnow)


class AuditLog(Base):
    """Who did what to whom. Written for every teacher action that changes or
    removes something; the target is text, so entries outlive what they name."""
    __tablename__ = "audit_log"

    id = Column(String, primary_key=True, default=gen_id)
    actor = Column(String, nullable=False)
    action = Column(String, nullable=False)
    target = Column(String, nullable=False)
    created_at = Column(DateTime, default=utcnow, index=True)


class TestPaper(Base):
    __tablename__ = "test_papers"

    id = Column(String, primary_key=True, default=gen_id)
    subject_id = Column(String, nullable=True)
    title = Column(String, nullable=False)
    grade_level = Column(String, nullable=False)
    active = Column(Boolean, default=True)
    duration_minutes = Column(Integer, default=10)  # unused: the time limit is time_limit_minutes
    # None = the default limit of 3 minutes per question.
    time_limit_minutes = Column(Integer, nullable=True)
    # When students may start it (UTC); None = no limit on that side.
    opens_at = Column(DateTime, nullable=True)
    closes_at = Column(DateTime, nullable=True)
    # A practice paper can be sat any number of times; its scores are never recorded as results.
    practice = Column(Boolean, nullable=True)
    language = Column(String, nullable=True)  # "hi" for a Hindi paper; None = English
    questions = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime, default=utcnow)


class Result(Base):
    __tablename__ = "results"

    id = Column(String, primary_key=True, default=gen_id)
    student_user_id = Column(String, ForeignKey("users.id"), nullable=False)
    student_id = Column(String, nullable=False)
    student_name = Column(String, nullable=False)
    grade_level = Column(String, nullable=False)
    subject_id = Column(String, nullable=True)
    test_title = Column(String, nullable=False)
    date = Column(String, nullable=False)
    score = Column(Integer, default=0)
    max_score = Column(Integer, default=100)
    correct_count = Column(Integer, default=0)
    partial_count = Column(Integer, default=0)
    wrong_count = Column(Integer, default=0)
    struggling_topics = Column(JSON, default=list)
    pronunciation_note = Column(String, nullable=True)
    status = Column(String, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    student = relationship("User", back_populates="results")


class ExamAttempt(Base):
    """One sitting of one paper by one student. Every question is graded
    server-side against this attempt, and the final Result is computed from
    those stored grades — never from numbers the client reports."""
    __tablename__ = "exam_attempts"

    id = Column(String, primary_key=True, default=gen_id)
    student_user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    # Deliberately not a foreign key, and the title/subject/question count are
    # snapshotted: deleting a paper must not break or corrupt in-flight attempts.
    paper_id = Column(String, nullable=False)
    paper_title = Column(String, nullable=False)
    subject_id = Column(String, nullable=True)
    question_count = Column(Integer, nullable=False)
    time_limit_seconds = Column(Integer, nullable=True)  # the paper's limit when the sitting began; None = 3 min per question
    practice = Column(Boolean, nullable=True)
    # A practice sitting ends without a Result row, so this marks it finished.
    finished_at = Column(DateTime, nullable=True)
    result_id = Column(String, ForeignKey("results.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)

    answers = relationship("AttemptAnswer", back_populates="attempt", cascade="all, delete-orphan")
    events = relationship("AttemptEvent", cascade="all, delete-orphan")


class RetakeApproval(Base):
    """An admin's one-time permission for a student to sit a paper again. A
    paper that has already been attempted is locked until one of these exists;
    starting the new attempt uses it up."""
    __tablename__ = "retake_approvals"
    __table_args__ = (UniqueConstraint("student_user_id", "paper_id", name="uq_retake_student_paper"),)

    id = Column(String, primary_key=True, default=gen_id)
    student_user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    paper_id = Column(String, nullable=False)
    created_at = Column(DateTime, default=utcnow)


class AttemptAnswer(Base):
    __tablename__ = "attempt_answers"
    # A question can be graded once per attempt, so a student can't keep
    # re-answering until the grader is satisfied.
    __table_args__ = (UniqueConstraint("attempt_id", "question_index", name="uq_attempt_question"),)

    id = Column(String, primary_key=True, default=gen_id)
    attempt_id = Column(String, ForeignKey("exam_attempts.id"), nullable=False, index=True)
    question_index = Column(Integer, nullable=False)
    status = Column(String, nullable=False)
    score = Column(Integer, nullable=False)
    max_score = Column(Integer, nullable=False)
    topic_tag = Column(String, nullable=False)
    retry_count = Column(Integer, default=0)
    # The evidence behind the grade. Null on answers graded before these existed.
    question_text = Column(Text, nullable=True)
    transcript = Column(Text, nullable=True)
    feedback = Column(Text, nullable=True)
    grader = Column(String, nullable=True)  # "llm", "keyword" (no Gemini key), or "fallback" (Gemini failed)
    confidence = Column(Float, nullable=True)
    stt_confidence = Column(Float, nullable=True)  # speech recogniser's score, client-reported
    # One follow-up, offered by the server for a partly correct answer. The
    # grade can only rise from it; score_before_follow_up keeps the first one.
    follow_up_question = Column(Text, nullable=True)
    follow_up_transcript = Column(Text, nullable=True)
    score_before_follow_up = Column(Integer, nullable=True)
    # A teacher's correction. `score` stays what the grader gave, so the
    # original is never lost; everything downstream reads final_score.
    override_score = Column(Integer, nullable=True)
    override_reason = Column(String, nullable=True)
    override_at = Column(DateTime, nullable=True)
    override_by = Column(String, nullable=True)

    attempt = relationship("ExamAttempt", back_populates="answers")

    @property
    def final_score(self) -> int:
        return self.score if self.override_score is None else self.override_score

    @property
    def final_status(self) -> str:
        if self.override_score is None:
            return self.status
        if self.override_score >= self.max_score:
            return "correct"
        return "partially_correct" if self.override_score > 0 else "incorrect"


class AttemptEvent(Base):
    """Something the exam page noticed during a sitting (left full screen,
    switched tab, pasted). Client-reported, so it is a flag for a teacher to
    weigh, never a penalty."""
    __tablename__ = "attempt_events"

    id = Column(String, primary_key=True, default=gen_id)
    attempt_id = Column(String, ForeignKey("exam_attempts.id"), nullable=False, index=True)
    kind = Column(String, nullable=False)
    question_index = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=utcnow)


class RateLimitEvent(Base):
    """One counted event (an attempt, a failure) for a rate-limit key. Lives in
    the database, not process memory, so the limits hold across serverless
    instances and restarts."""
    __tablename__ = "rate_limit_events"

    id = Column(String, primary_key=True, default=gen_id)
    key = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=utcnow, index=True)
