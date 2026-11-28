import app.routers.auth as auth_router
from app.config import settings
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
UID = "69fe4103-158a-4748-befb-ec304aaf634e"


class Resp:
    def __init__(self, status_code, body):
        self.status_code, self._body = status_code, body

    def json(self):
        return self._body


def fake_supabase(monkeypatch, user_status=200, admin_rows=({"role": "admin"},)):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_publishable_key", "sb_publishable_x")

    def get(url, **kw):
        if url.endswith("/auth/v1/user"):
            return Resp(user_status, {"id": UID, "email": "head@cognify.test"})
        assert kw["params"]["user_id"] == f"eq.{UID}"
        return Resp(200, list(admin_rows))

    monkeypatch.setattr(auth_router.requests, "get", get)


def test_cognify_admin_gets_an_admin_session(monkeypatch):
    fake_supabase(monkeypatch)
    res = client.post("/api/auth/cognify-login", json={"access_token": "t"})
    assert res.status_code == 200 and res.json()["user"]["role"] == "admin"
    me = client.get("/api/auth/me", headers={"Authorization": "Bearer " + res.json()["token"]})
    assert me.json()["role"] == "admin" and me.json()["owner"]
    from app.deps import get_current_principal
    from fastapi.security import HTTPAuthorizationCredentials
    p = get_current_principal(HTTPAuthorizationCredentials(scheme="Bearer", credentials=res.json()["token"]), db=None)
    assert p.owner and p.actor == "Cognify: head@cognify.test"  # the audit log names who acted


def test_non_admin_and_bad_session_are_refused(monkeypatch):
    fake_supabase(monkeypatch, admin_rows=())
    assert client.post("/api/auth/cognify-login", json={"access_token": "t"}).status_code == 401
    fake_supabase(monkeypatch, user_status=401)
    assert client.post("/api/auth/cognify-login", json={"access_token": "t"}).status_code == 401


def test_unconfigured_is_unavailable(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "")
    assert client.post("/api/auth/cognify-login", json={"access_token": "t"}).status_code == 503
