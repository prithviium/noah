import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.grading import evaluate_answer
from app.main import SECURITY_HEADERS, app

client = TestClient(app)
ADMIN = {"Authorization": "Bearer " + client.post("/api/auth/admin-login", json={"passkey": "a" * 20}).json()["token"]}


_students = {}  # signups are rate limited per address, so reuse accounts across tests


def student(n):
    if n not in _students:
        _students[n] = _signup(n)
    return _students[n]


def _signup(n):
    r = client.post("/api/auth/signup", json=dict(
        email=f"s{n}@x.com", password="password1", student_name=f"S{n}", student_id=str(n), grade_level="Class 5", consent=True))
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def paper(n_questions=2):
    qs = [dict(text=f"q{i}", keywords=["cell"]) for i in range(n_questions)]
    r = client.post("/api/papers", headers=ADMIN, json=dict(title="P", gradeLevel="All Grades", questions=qs))
    return r.json()["id"]


def grade(h, attempt, i, text="a cell is the unit of life"):
    return client.post(f"/api/attempts/{attempt}/questions/{i}/grade", headers=h, json={"transcript": text})


def test_exam_flow_locks_after_finish_and_finish_is_idempotent():
    h, pid = student(1), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    assert grade(h, a, 0).status_code == 200
    assert grade(h, a, 0).status_code == 409  # one grade per question
    assert client.post(f"/api/attempts/{a}/finish", headers=h).status_code == 400  # question 1 unanswered
    assert grade(h, a, 1).status_code == 200
    first = client.post(f"/api/attempts/{a}/finish", headers=h).json()
    assert client.post(f"/api/attempts/{a}/finish", headers=h).json()["id"] == first["id"]
    assert len(client.get("/api/results/mine", headers=h).json()) == 1
    assert client.post("/api/attempts", headers=h, json={"paperId": pid}).status_code == 403
    assert first["date"].endswith("Z")


def test_unfinished_attempt_is_resumed_not_locked():
    h, pid = student(2), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()
    assert client.post("/api/attempts", headers=h, json={"paperId": pid}).json() == a


def test_deleting_a_paper_drops_in_progress_attempts():
    h, pid = student(3), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    assert client.delete(f"/api/papers/{pid}", headers=ADMIN).status_code == 204
    assert grade(h, a, 0).status_code == 404


def test_student_cannot_use_admin_routes():
    h = student(4)
    assert client.get("/api/results", headers=h).status_code == 403
    assert client.post("/api/papers", headers=h, json={}).status_code == 403
    assert client.get("/api/results").status_code == 401


def test_students_see_questions_only_once_started_and_never_the_rubric():
    h, pid = student(5), paper()
    listed = client.get(f"/api/papers/{pid}", headers=h).json()
    assert listed["questions"] == [] and listed["questionCount"] == 2  # can't read ahead
    assert all(p["questions"] == [] for p in client.get("/api/papers", headers=h).json())
    started = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()
    q = started["questions"][0]
    assert q["text"] == "q0" and "keywords" not in q and "acceptedAnswers" not in q
    resumed = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()
    assert resumed["attemptId"] == started["attemptId"] and resumed["questions"] == started["questions"]


def test_keywords_match_whole_words_only():
    q = {"keywords": ["ant", "e.g."], "points": 10}
    assert evaluate_answer(q, "this is an important question")["matchedKeywords"] == []
    assert evaluate_answer(q, "the ant colony works e.g. together")["matchedKeywords"] == ["ant", "e.g."]


def test_a_recited_word_list_is_not_marked_correct():
    q = {"points": 10, "keywords": ["chlorophyll", "sunlight", "glucose", "oxygen", "carbon dioxide"],
         "acceptedAnswers": ["plants use sunlight and chlorophyll to turn carbon dioxide and water into glucose and oxygen"]}
    dump = "plants water sunlight light energy chlorophyll leaf glucose sugar starch oxygen carbon dioxide roots cells photosynthesis"
    assert evaluate_answer(q, dump)["status"] != "correct"
    real = "plants take in carbon dioxide and water and use the energy of sunlight, caught by chlorophyll, to make glucose and give off oxygen"
    assert evaluate_answer(q, real)["status"] == "correct"


def test_vercel_json_csp_matches_the_app():
    cfg = json.loads((Path(__file__).resolve().parents[2] / "vercel.json").read_text())
    csp = next(h["value"] for h in cfg["headers"][0]["headers"] if h["key"] == "Content-Security-Policy")
    assert csp == SECURITY_HEADERS["Content-Security-Policy"]


def test_answers_are_recorded_and_a_teacher_can_adjust_a_grade():
    h, pid = student(7), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    grade(h, a, 0, "a cell is the unit of life")
    grade(h, a, 1, "no idea at all really")
    result = client.post(f"/api/attempts/{a}/finish", headers=h).json()
    rid = result["id"]

    answers = client.get(f"/api/results/{rid}/answers", headers=ADMIN).json()
    assert [x["transcript"] for x in answers] == ["a cell is the unit of life", "no idea at all really"]
    assert answers[0]["grader"] == "keyword" and answers[0]["questionText"] == "q0"
    mine = client.get(f"/api/results/{rid}/answers", headers=h).json()
    assert mine[0]["grader"] is None and mine[0]["confidence"] is None  # teacher-only

    assert client.get(f"/api/results/{rid}/answers", headers=student(8)).status_code == 404
    url = f"/api/results/{rid}/answers/1"
    assert client.put(url, headers=h, json={"score": 10, "reason": "mine"}).status_code == 403
    assert client.put(url, headers=ADMIN, json={"score": 99, "reason": "too high"}).status_code == 400
    assert client.put(url, headers=ADMIN, json={"score": 10}).status_code == 422  # a reason is required

    before = answers[1]["score"]
    adjusted = client.put(url, headers=ADMIN, json={"score": 10, "reason": "Speech-to-text misheard the answer"}).json()
    assert (result["score"], adjusted["score"], adjusted["correctCount"]) == (25, 75, 1)
    second = client.get(f"/api/results/{rid}/answers", headers=ADMIN).json()[1]
    assert second["originalScore"] == before and second["score"] == 10 and second["status"] == "correct"
    assert client.get("/api/results/mine", headers=h).json()[0]["score"] == adjusted["score"]


def test_gemini_failure_is_retried_then_flagged_as_fallback(monkeypatch):
    from types import SimpleNamespace
    from app.routers import attempts

    calls = []
    monkeypatch.setattr(attempts, "settings", SimpleNamespace(gemini_api_key="x"))
    monkeypatch.setattr(attempts, "evaluate_answer_llm", lambda q, t, *follow: calls.append(t))  # always fails -> None

    h, pid = student(9), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    grade(h, a, 0)
    grade(h, a, 1, "   ")  # empty answer: the LLM is skipped by design, so not a failure
    assert len(calls) == 3  # question 0 tried twice, the blank answer once
    rid = client.post(f"/api/attempts/{a}/finish", headers=h).json()["id"]

    graders = [x["grader"] for x in client.get(f"/api/results/{rid}/answers", headers=ADMIN).json()]
    assert graders == ["fallback", "keyword"]
    mine = [r for r in client.get("/api/results", headers=ADMIN).json() if r["id"] == rid][0]
    assert mine["fallbackGraded"] is True


def test_clarity_note_comes_from_recogniser_confidence_not_retries():
    h, pid = student(1), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    spoken = lambda i, conf: client.post(f"/api/attempts/{a}/questions/{i}/grade", headers=h,
                                         json={"transcript": "a cell is the unit of life", "retryCount": 9, "sttConfidence": conf})
    assert spoken(0, 1.5).status_code == 422  # out of range
    assert spoken(0, 0.4).status_code == 200
    assert spoken(1, 0.5).status_code == 200  # lots of retries, but the note ignores them
    result = client.post(f"/api/attempts/{a}/finish", headers=h).json()
    assert result["pronunciationNote"].startswith("FLAGGED") and "45%" in result["pronunciationNote"]

    admin_view = client.get(f"/api/results/{result['id']}/answers", headers=ADMIN).json()
    assert admin_view[0]["sttConfidence"] == 0.4
    assert client.get(f"/api/results/{result['id']}/answers", headers=h).json()[0]["sttConfidence"] is None

    typed = student(2)
    b = client.post("/api/attempts", headers=typed, json={"paperId": pid}).json()["attemptId"]
    grade(typed, b, 0), grade(typed, b, 1)
    assert "No spoken answers" in client.post(f"/api/attempts/{b}/finish", headers=typed).json()["pronunciationNote"]


def test_expired_attempt_stops_grading_and_finishes_with_blanks_scored_zero():
    from datetime import timedelta
    from app.models import utcnow
    from app.database import SessionLocal
    from app.models import ExamAttempt

    h, pid = student(3), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    assert grade(h, a, 0).status_code == 200
    assert client.post(f"/api/attempts/{a}/finish", headers=h).status_code == 400  # not out of time yet

    with SessionLocal() as db:  # pretend the sitting began two hours ago
        db.get(ExamAttempt, a).created_at = utcnow() - timedelta(hours=2)
        db.commit()
    assert grade(h, a, 1).status_code == 410
    result = client.post(f"/api/attempts/{a}/finish", headers=h).json()
    answers = client.get(f"/api/results/{result['id']}/answers", headers=ADMIN).json()
    assert [x["score"] for x in answers][1] == 0 and answers[1]["transcript"] == ""
    assert client.get(f"/api/results/{result['id']}/answers", headers=ADMIN).json()[1]["grader"] == "timeout"


def test_an_expired_sitting_is_marked_not_resumed():
    from datetime import timedelta
    from app.models import utcnow
    from app.database import SessionLocal
    from app.models import ExamAttempt

    h, pid = student(6), paper()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    assert grade(h, a, 0).status_code == 200
    with SessionLocal() as db:
        db.get(ExamAttempt, a).created_at = utcnow() - timedelta(hours=2)
        db.commit()
    restart = client.post("/api/attempts", headers=h, json={"paperId": pid})
    assert restart.status_code == 410 and "ran out" in restart.json()["detail"]
    mine = [r for r in client.get("/api/results/mine", headers=h).json() if r["testTitle"] == "P"]
    assert mine  # the sitting was closed and scored


def test_integrity_events_are_logged_for_teachers_only_and_counted():
    h, pid = student(4), paper(1)
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    url = f"/api/attempts/{a}/events"
    assert client.post(url, headers=h, json={"kind": "paste", "questionIndex": 0}).status_code == 204
    assert client.post(url, headers=h, json={"kind": "tab_hidden"}).status_code == 204
    assert client.post(url, headers=h, json={"kind": "made_up"}).status_code == 422
    assert client.post(url, headers=ADMIN, json={"kind": "paste"}).status_code == 403
    assert client.post(f"/api/attempts/{a}/events", headers=student(7), json={"kind": "paste"}).status_code == 404

    grade(h, a, 0)
    rid = client.post(f"/api/attempts/{a}/finish", headers=h).json()["id"]
    assert client.post(url, headers=h, json={"kind": "paste"}).status_code == 204  # ignored once finished
    assert [e["kind"] for e in client.get(f"/api/results/{rid}/events", headers=ADMIN).json()] == ["paste", "tab_hidden"]
    assert client.get(f"/api/results/{rid}/events", headers=h).status_code == 403
    listed = [r for r in client.get("/api/results", headers=ADMIN).json() if r["id"] == rid][0]
    assert listed["integrityFlags"] == 2
    assert client.get("/api/results/mine", headers=h).json()[0]["integrityFlags"] == 0


def test_signup_needs_consent_and_a_teacher_can_erase_a_student():
    from app.database import SessionLocal
    from app.models import AttemptAnswer, AttemptEvent, ExamAttempt, Result, User

    body = dict(email="gone@x.com", password="password1", student_name="Gone", student_id="99", grade_level="Class 5")
    assert client.post("/api/auth/signup", json=body).status_code == 400  # no consent given
    # signups are rate limited, so reuse a student who already exists for the erase check
    h, pid = student(1), paper(1)
    me = client.get("/api/auth/me", headers=h).json()
    a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    grade(h, a, 0)
    client.post(f"/api/attempts/{a}/events", headers=h, json={"kind": "paste"})
    client.post(f"/api/attempts/{a}/finish", headers=h)
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == me["email"]).one()
        uid = user.id
        assert user.consent_at is not None

    assert client.delete(f"/api/results/students/{uid}", headers=h).status_code == 403
    assert client.delete(f"/api/results/students/{uid}", headers=ADMIN).status_code == 204
    assert client.delete(f"/api/results/students/{uid}", headers=ADMIN).status_code == 404
    with SessionLocal() as db:
        for model, col in [(User, User.id), (Result, Result.student_user_id), (ExamAttempt, ExamAttempt.student_user_id)]:
            assert db.query(model).filter(col == uid).count() == 0
        assert db.query(AttemptAnswer).filter(AttemptAnswer.attempt_id == a).count() == 0
        assert db.query(AttemptEvent).filter(AttemptEvent.attempt_id == a).count() == 0
    _students.pop(1)  # the account is gone; later tests sign up afresh


def test_teachers_have_own_logins_and_their_actions_are_attributed():
    t = dict(name="Ms Rao", email="rao@school.com", password="teacherpass1")
    assert client.post("/api/teachers", headers=student(2), json=t).status_code == 403
    teacher = client.post("/api/teachers", headers=ADMIN, json=t)
    assert teacher.status_code == 200
    assert client.post("/api/teachers", headers=ADMIN, json={**t, "email": "RAO@school.com"}).status_code == 400  # same email

    bad = client.post("/api/auth/teacher-login", json={"email": t["email"], "password": "wrong-password"})
    assert bad.status_code == 401
    ok = client.post("/api/auth/teacher-login", json={"email": t["email"], "password": t["password"]}).json()
    th = {"Authorization": "Bearer " + ok["token"]}
    assert ok["user"]["role"] == "admin" and ok["user"]["owner"] is False
    assert client.get("/api/results", headers=th).status_code == 200  # a teacher can do the teacher's work
    assert client.get("/api/teachers", headers=th).status_code == 403  # but not manage teachers

    # her adjustment is attributed to her, and the activity log shows it
    s, pid = student(3), paper(1)
    a = client.post("/api/attempts", headers=s, json={"paperId": pid}).json()["attemptId"]
    grade(s, a, 0)
    rid = client.post(f"/api/attempts/{a}/finish", headers=s).json()["id"]
    assert client.put(f"/api/results/{rid}/answers/0", headers=th, json={"score": 10, "reason": "Heard it right"}).status_code == 200
    assert client.get(f"/api/results/{rid}/answers", headers=ADMIN).json()[0]["overrideBy"] == t["email"]
    log = client.get("/api/audit", headers=th).json()
    assert any(e["actor"] == t["email"] and e["action"] == "adjusted a grade" for e in log)
    assert any(e["actor"] == "owner" and e["action"] == "added teacher" for e in log)
    assert client.get("/api/audit", headers=s).status_code == 403

    # removing her ends her session straight away
    assert client.delete(f"/api/teachers/{teacher.json()['id']}", headers=ADMIN).status_code == 204
    assert client.get("/api/results", headers=th).status_code == 401


def test_teacher_can_reset_a_forgotten_password_and_the_student_then_picks_their_own():
    me = client.get("/api/auth/me", headers=student(2)).json()
    uid = [u["userId"] for u in client.get("/api/results/students", headers=ADMIN).json() if u["studentId"] == me["studentId"]][0]
    assert client.post(f"/api/results/students/{uid}/reset-password", headers=student(2)).status_code == 403

    temp = client.post(f"/api/results/students/{uid}/reset-password", headers=ADMIN).json()["temporaryPassword"]
    assert client.post("/api/auth/login", json={"email": me["email"], "password": "password1"}).status_code == 401
    login = client.post("/api/auth/login", json={"email": me["email"], "password": temp}).json()
    assert login["user"]["mustChangePassword"] is True
    h = {"Authorization": "Bearer " + login["token"]}

    change = lambda cur, new: client.post("/api/auth/change-password", headers=h, json={"current": cur, "new": new})
    assert change("not-the-password", "brandnew-pass1").status_code == 400
    assert change(temp, "short").status_code == 422
    assert change(temp, "brandnew-pass1").status_code == 204
    again = client.post("/api/auth/login", json={"email": me["email"], "password": "brandnew-pass1"}).json()
    assert again["user"]["mustChangePassword"] is False
    assert any(e["action"] == "reset a password" for e in client.get("/api/audit", headers=ADMIN).json())


def test_student_can_set_and_remove_a_profile_picture():
    h = student(1)
    pic = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
    assert client.put("/api/auth/avatar", headers=h, json={"avatar": pic}).json()["avatar"] == pic
    assert client.get("/api/auth/me", headers=h).json()["avatar"] == pic
    assert client.put("/api/auth/avatar", headers=h, json={"avatar": "http://evil/x.png"}).status_code == 422
    assert client.put("/api/auth/avatar", headers=ADMIN, json={"avatar": pic}).status_code == 403
    assert client.put("/api/auth/avatar", headers=h, json={"avatar": None}).json()["avatar"] is None


def test_paper_analytics_csv_export_and_total():
    import csv, io
    pid = paper(2)
    for n, said in ((1, "a cell is the unit of life"), (2, "no idea at all really")):
        h = student(n)
        a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
        grade(h, a, 0, said), grade(h, a, 1, said)
        client.post(f"/api/attempts/{a}/finish", headers=h)

    stats = client.get(f"/api/analytics/papers/{pid}", headers=ADMIN).json()
    assert stats["sittings"] == 2 and stats["paperTitle"] == "P" and len(stats["questions"]) == 2
    q0 = stats["questions"][0]
    assert q0["answers"] == 2 and q0["partial"] == 1 and q0["incorrect"] == 1 and q0["averagePercent"] == 25
    assert client.get(f"/api/analytics/papers/{pid}", headers=student(1)).status_code == 403
    assert client.get("/api/analytics/papers/nope", headers=ADMIN).status_code == 404
    empty = client.get(f"/api/analytics/papers/{paper(1)}", headers=ADMIN).json()
    assert empty["sittings"] == 0 and empty["averagePercent"] is None

    total = client.get("/api/results/total", headers=ADMIN).json()
    assert total["total"] >= 2 and total["shown"] == min(total["total"], 2000)
    assert client.get("/api/results/total", headers=student(1)).status_code == 403

    res = client.get("/api/results/export.csv", headers=ADMIN)
    assert res.headers["content-type"].startswith("text/csv") and "attachment" in res.headers["content-disposition"]
    assert res.content.startswith("\ufeff".encode())  # so Excel reads Hindi correctly
    rows = list(csv.reader(io.StringIO(res.text.lstrip("\ufeff"))))
    assert rows[0][0] == "Student ID" and len(rows) - 1 == total["total"]
    assert client.get("/api/results/export.csv", headers=student(1)).status_code == 403


def test_csv_cells_that_look_like_formulas_are_defused():
    from app.routers.results import _cell
    assert _cell("=HYPERLINK(1)") == "'=HYPERLINK(1)" and _cell("+1") == "'+1" and _cell("@x") == "'@x"
    assert _cell("Alex") == "Alex" and _cell(None) == "" and _cell(85) == "85"


def test_teacher_login_caps_wrong_passwords_across_addresses(monkeypatch):
    from itertools import count
    from app.routers import auth as auth_router
    t = dict(name="Mr Iyer", email="iyer@school.com", password="teacherpass1")
    assert client.post("/api/teachers", headers=ADMIN, json=t).status_code == 200
    ips = count()
    monkeypatch.setattr(auth_router.ratelimit, "client_ip", lambda request: f"10.0.0.{next(ips)}")  # a new address every try
    monkeypatch.setattr(auth_router, "LOGIN_FAIL_EMAIL_LIMIT", (3, 3600))
    for _ in range(3):
        assert client.post("/api/auth/teacher-login", json={**t, "password": "wrong-password"}).status_code == 401
    assert client.post("/api/auth/teacher-login", json=t).status_code == 429


def test_wrong_class_codes_are_rate_limited(monkeypatch):
    from app.config import settings
    from app.routers import auth as auth_router
    monkeypatch.setattr(settings, "student_signup_code", "ROOM-42")
    monkeypatch.setattr(auth_router, "SIGNUP_CODE_FAIL_LIMIT", (3, 900))
    body = dict(email="guess@x.com", password="password1", student_name="G", student_id="g1", grade_level="Class 5", consent=True)
    for code in ("AAAA", "BBBB", "CCCC"):
        assert client.post("/api/auth/signup", json={**body, "signup_code": code}).status_code == 403
    assert client.post("/api/auth/signup", json={**body, "signup_code": "ROOM-42"}).status_code == 429


def test_simultaneous_wrong_passwords_cannot_all_slip_past_the_limit(monkeypatch):
    import time
    from concurrent.futures import ThreadPoolExecutor
    from app.routers import auth as auth_router
    monkeypatch.setattr(auth_router, "LOGIN_FAIL_LIMIT", (3, 900))
    monkeypatch.setattr(auth_router, "verify_password", lambda p, h: time.sleep(0.3) or False)  # slow, like bcrypt
    burst = lambda _: client.post("/api/auth/login", json={"email": "burst@x.com", "password": "guess"}).status_code
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(burst, range(8)))
    assert codes.count(401) <= 3 and set(codes) <= {401, 429}


def test_paper_time_limit_and_opening_window():
    from datetime import timedelta
    from app.models import utcnow
    from app.database import SessionLocal
    from app.models import ExamAttempt
    qs = [dict(text="q0", keywords=["cell"])]
    iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%SZ")
    now = utcnow()

    def make(**extra):
        r = client.post("/api/papers", headers=ADMIN, json=dict(title="Timed", gradeLevel="All Grades", questions=qs, **extra))
        assert r.status_code == 200, r.text
        return r.json()

    h = student(7)
    later = make(opensAt=iso(now + timedelta(hours=1)))
    assert later["opensAt"] == iso(now + timedelta(hours=1))
    assert client.post("/api/attempts", headers=h, json={"paperId": later["id"]}).json()["detail"] == "This paper is not open yet."
    closed = make(closesAt=iso(now - timedelta(minutes=1)))
    assert client.post("/api/attempts", headers=h, json={"paperId": closed["id"]}).json()["detail"] == "This paper has closed."
    bad = client.post("/api/papers", headers=ADMIN, json=dict(title="X", gradeLevel="All Grades", questions=qs,
                                                             opensAt=iso(now), closesAt=iso(now - timedelta(hours=1))))
    assert bad.status_code == 422

    timed = make(timeLimitMinutes=2, closesAt=iso(now + timedelta(hours=1)))
    started = client.post("/api/attempts", headers=h, json={"paperId": timed["id"]}).json()
    assert 100 < started["secondsLeft"] <= 120  # the paper's 2 minutes, not 3 per question
    with SessionLocal() as db:  # 3 minutes in: past the paper's limit though within the default
        db.get(ExamAttempt, started["attemptId"]).created_at = utcnow() - timedelta(minutes=3)
        db.commit()
    assert grade(h, started["attemptId"], 0).status_code == 410


CELL_Q = dict(text="What is a cell?", keywords=["cell", "membrane", "nucleus", "energy"],
              acceptedAnswers=["a cell has a membrane and a nucleus and it uses energy"])


def cell_paper(n=1, **extra):
    r = client.post("/api/papers", headers=ADMIN, json=dict(title="Cells", gradeLevel="All Grades", questions=[CELL_Q] * n, **extra))
    return r.json()["id"]


def follow_up(h, attempt, i, text):
    return client.post(f"/api/attempts/{attempt}/questions/{i}/follow-up", headers=h, json={"transcript": text})


def test_a_partly_right_answer_gets_one_follow_up_that_can_only_raise_the_grade():
    h = student(8)
    a = client.post("/api/attempts", headers=h, json={"paperId": cell_paper()}).json()["attemptId"]
    first = grade(h, a, 0, "the cell is the unit of life").json()
    assert first["status"] == "partially_correct" and first["followUp"]
    raised = follow_up(h, a, 0, "the membrane and the nucleus hold it together and it uses energy").json()
    assert raised["status"] == "correct" and raised["score"] == 10
    assert follow_up(h, a, 0, "again").status_code == 409  # one follow-up only
    result = client.post(f"/api/attempts/{a}/finish", headers=h).json()
    review = client.get(f"/api/results/{result['id']}/answers", headers=h).json()[0]
    assert review["followUpQuestion"] == first["followUp"] and review["scoreBeforeFollowUp"] == 5 and review["score"] == 10


def test_follow_ups_are_only_for_questions_the_server_asked_one_on(monkeypatch):
    from app.routers import attempts
    h = student(9)
    a = client.post("/api/attempts", headers=h, json={"paperId": cell_paper(2)}).json()["attemptId"]
    assert follow_up(h, a, 0, "anything").status_code == 404  # not answered yet
    right = grade(h, a, 0, "a cell has a membrane and a nucleus and it uses energy").json()
    assert right["status"] == "correct" and right["followUp"] is None
    assert follow_up(h, a, 0, "a free regrade please").status_code == 404
    grade(h, a, 1, "the cell is the unit of life")
    # A reply graded lower never takes the first grade away.
    monkeypatch.setattr(attempts, "_grade", lambda *args, **kw: ({"status": "incorrect", "score": 0, "feedback": "x", "confidence": 1}, "llm"))
    kept = follow_up(h, a, 1, "nonsense").json()
    assert kept["score"] == 5 and kept["status"] == "partially_correct"


def test_no_follow_up_without_time_for_it_or_after_time_is_up():
    from datetime import timedelta
    from app.models import utcnow
    from app.database import SessionLocal
    from app.models import ExamAttempt
    h = student(10)
    tight = client.post("/api/attempts", headers=h, json={"paperId": cell_paper(2, timeLimitMinutes=2)}).json()["attemptId"]
    assert grade(h, tight, 0, "the cell is the unit of life").json()["followUp"] is None  # 120s left, 180s needed
    h2 = student(11)
    a = client.post("/api/attempts", headers=h2, json={"paperId": cell_paper()}).json()["attemptId"]
    assert grade(h2, a, 0, "the cell is the unit of life").json()["followUp"]
    with SessionLocal() as db:
        db.get(ExamAttempt, a).created_at = utcnow() - timedelta(hours=2)
        db.commit()
    assert follow_up(h2, a, 0, "the membrane and the nucleus").status_code == 410


def test_a_follow_up_never_carries_the_answer_key(monkeypatch):
    from types import SimpleNamespace
    from app.grading import GENERIC_FOLLOW_UP, safe_follow_up
    from app.routers import attempts
    said = "the cell is the unit of life"
    assert safe_follow_up(CELL_Q, said, "What does the membrane do?") == GENERIC_FOLLOW_UP  # names a missing idea
    assert safe_follow_up(CELL_Q, said, "Why is the cell called that?") == "Why is the cell called that?"
    # A follow-up returned with any other verdict is dropped.
    monkeypatch.setattr(attempts, "settings", SimpleNamespace(gemini_api_key="x"))
    monkeypatch.setattr(attempts, "evaluate_answer_llm", lambda *a: {"status": "correct", "score": 10, "maxScore": 10, "confidence": 1,
                                                                    "feedback": "ok", "topicTag": "t", "followUp": "Say more?"})
    h = student(12)
    a = client.post("/api/attempts", headers=h, json={"paperId": cell_paper()}).json()["attemptId"]
    assert grade(h, a, 0, said).json()["followUp"] is None


def test_practice_papers_can_be_repeated_and_are_never_recorded():
    from datetime import timedelta
    from app.models import utcnow
    from app.database import SessionLocal
    from app.models import ExamAttempt
    h = student(13)
    pid = client.post("/api/papers", headers=ADMIN, json=dict(title="Practice cells", gradeLevel="All Grades", practice=True,
                                                             questions=[dict(text="q0", keywords=["cell"])])).json()["id"]
    assert client.get(f"/api/papers/{pid}", headers=h).json()["practice"] is True
    sittings = []
    for _ in range(2):  # no lock: a second practice needs no approval
        a = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
        assert grade(h, a, 0).status_code == 200
        done = client.post(f"/api/attempts/{a}/finish", headers=h).json()
        assert done["practice"] is True and done["testTitle"] == "Practice cells"
        sittings.append(a)
    assert sittings[0] != sittings[1]
    assert pid not in client.get("/api/attempts/mine", headers=h).json()["attemptedPaperIds"]
    assert not any(r["testTitle"] == "Practice cells" for r in client.get("/api/results/mine", headers=h).json())
    assert not any(r["testTitle"] == "Practice cells" for r in client.get("/api/results", headers=ADMIN).json())
    assert client.get(f"/api/analytics/papers/{pid}", headers=ADMIN).json()["sittings"] == 0
    me = next(s for s in client.get("/api/results/students", headers=ADMIN).json() if s["studentId"] == "13")
    seen = next(p for p in client.get(f"/api/retakes/{me['userId']}", headers=ADMIN).json() if p["paperId"] == pid)
    assert seen["practice"] is True and seen["attempts"] == 2  # teachers see that practice happened
    # An abandoned practice sitting that ran out of time just starts fresh.
    stale = client.post("/api/attempts", headers=h, json={"paperId": pid}).json()["attemptId"]
    with SessionLocal() as db:
        db.get(ExamAttempt, stale).created_at = utcnow() - timedelta(hours=2)
        db.commit()
    fresh = client.post("/api/attempts", headers=h, json={"paperId": pid})
    assert fresh.status_code == 200 and fresh.json()["attemptId"] != stale


def test_revoking_a_retake_is_audited_once_with_the_paper_title():
    h = student(15)
    pid = cell_paper()
    assert client.post("/api/attempts", headers=h, json={"paperId": pid}).status_code == 200
    me = next(s for s in client.get("/api/results/students", headers=ADMIN).json() if s["studentId"] == "15")
    url = f"/api/retakes/{me['userId']}/{pid}"
    assert client.post(url, headers=ADMIN).status_code == 204
    assert client.delete(url, headers=ADMIN).status_code == 204
    assert client.delete(url, headers=ADMIN).status_code == 204  # nothing left to revoke
    revoked = [e for e in client.get("/api/audit", headers=ADMIN).json() if e["action"] == "revoked a retake" and "(15)" in e["target"]]
    assert len(revoked) == 1 and client.get(f"/api/papers/{pid}", headers=ADMIN).json()["title"] in revoked[0]["target"]


HINDI_Q = dict(text="पौधे भोजन कैसे बनाते हैं?", keywords=["प्रकाश", "पानी", "पत्तियाँ"],
               acceptedAnswers=["पौधे सूर्य के प्रकाश और पानी से अपनी पत्तियों में भोजन बनाते हैं"], language="hi")


def test_hindi_answers_are_graded_in_hindi():
    right = evaluate_answer(HINDI_Q, "पौधे सूर्य के प्रकाश, पानी और हवा से पत्तियाँ में भोजन बनाते हैं क्योंकि उनमें हरा रंग होता है।")
    assert right["status"] == "correct" and right["feedback"].startswith("शाबाश")
    assert evaluate_answer(HINDI_Q, "प्रकाश पानी पत्तियाँ भोजन सूर्य हवा जड़ तना फूल")["status"] != "correct"  # a word list
    assert evaluate_answer(HINDI_Q, "पौधों को पानी चाहिए और वे बढ़ते हैं")["matchedKeywords"] == ["पानी"]  # ends in a vowel sign
    assert evaluate_answer(HINDI_Q, "यह किताब प्रकाशित हो चुकी है और पढ़ने में अच्छी है")["matchedKeywords"] == []  # not inside प्रकाशित
    assert evaluate_answer(HINDI_Q, "")["feedback"].startswith("मुझे इस प्रश्न का कोई उत्तर")


def test_hindi_follow_ups_and_paper_language(monkeypatch):
    from app.grading import SAY, evaluate_answer_llm, safe_follow_up
    from app import grading
    said = "पौधे पानी से भोजन बनाते हैं"
    assert safe_follow_up(HINDI_Q, said, "प्रकाश की क्या भूमिका है?") == SAY["hi"]["follow_up"]  # leaks प्रकाश
    assert safe_follow_up(HINDI_Q, said, "ऐसा क्यों होता है?") == "ऐसा क्यों होता है?"
    sent = {}
    monkeypatch.setattr(grading.settings, "gemini_api_key", "x")
    monkeypatch.setattr(grading.requests, "post", lambda url, **kw: sent.update(kw) or (_ for _ in ()).throw(RuntimeError()))
    assert evaluate_answer_llm(HINDI_Q, said) is None
    assert "This exam is in Hindi" in sent["json"]["systemInstruction"]["parts"][0]["text"]
    ok = client.post("/api/papers", headers=ADMIN, json=dict(title="हिंदी", gradeLevel="All Grades", language="hi", questions=[HINDI_Q]))
    assert ok.status_code == 200 and ok.json()["language"] == "hi"
    assert client.post("/api/papers", headers=ADMIN, json=dict(title="F", gradeLevel="All Grades", language="fr", questions=[HINDI_Q])).status_code == 422
    h = student(14)
    a = client.post("/api/attempts", headers=h, json={"paperId": ok.json()["id"]}).json()["attemptId"]
    assert grade(h, a, 0, "पौधों को पानी चाहिए और वे बढ़ते हैं").json()["feedback"].startswith("अच्छी शुरुआत")
