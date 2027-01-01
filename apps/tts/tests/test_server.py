import pytest
from fakes import VIDEO, FakeApi, FakeEngine
from fastapi.testclient import TestClient

import yt_tts.__main__ as main
from yt_tts.server import create_app
from yt_tts.worker import Worker

KEY = {"x-api-key": "k"}


def client(api=None):
    api, engine = api or FakeApi(1), FakeEngine()
    worker = Worker(api.client, engine)  # không start: chỉ kiểm tra việc xếp hàng
    return TestClient(create_app("k", api.client, engine, worker))


def test_health_needs_no_key():
    assert client().get("/health").json() == {"ok": True, "ready": True}


@pytest.mark.parametrize("headers", [{}, {"x-api-key": "sai"}])
def test_wrong_key_is_rejected(headers):
    c = client()
    assert c.get("/voices", headers=headers).status_code == 401
    assert c.get("/status", headers=headers).status_code == 401
    assert c.post("/synthesize", json={"videoId": VIDEO}, headers={**headers, "origin": "https://la.example"}).status_code == 401
    assert c.get("/status", headers=KEY).json()["queue"] == []


def test_no_cors_headers():
    res = client().options("/synthesize", headers={"origin": "https://la.example", "access-control-request-method": "POST"})
    assert "access-control-allow-origin" not in res.headers


def test_voices_and_synthesize():
    c = client()
    assert c.get("/voices", headers=KEY).json() == {"voices": ["Hải Đăng", "Mai Anh"]}
    res = c.post("/synthesize", json={"videoId": VIDEO}, headers=KEY)
    assert (res.status_code, res.json()["queue"]) == (202, [VIDEO])


def test_synthesize_errors():
    assert client().post("/synthesize", json={"videoId": "../x"}, headers=KEY).status_code == 422
    res = client(FakeApi(1, voice="Lạ")).post("/synthesize", json={"videoId": VIDEO}, headers=KEY)
    assert res.status_code == 400 and "Lạ" in res.json()["detail"]
    gone = FakeApi(1)
    gone.deleted = True
    assert client(gone).post("/synthesize", json={"videoId": VIDEO}, headers=KEY).status_code == 404


def test_listens_on_loopback_only(monkeypatch):
    used = {}
    monkeypatch.setenv("BACKEND_URL", "http://backend")
    monkeypatch.setenv("API_KEY", "k")
    monkeypatch.setattr(main, "DongLaoEngine", FakeEngine)
    monkeypatch.setattr(main.uvicorn, "run", lambda app, **kw: used.update(kw))
    main.main()
    assert used["host"] == "127.0.0.1"
