import threading

from fakes import VIDEO, FakeApi, FakeEngine

from yt_tts.worker import Worker


def run(api, engine):
    w = Worker(api.client, engine)
    w.start()
    w.submit(VIDEO)
    assert w.wait_idle()
    return w


def test_processes_parts_in_order():
    api = FakeApi(3)
    run(api, FakeEngine())
    assert api.uploads == [0, 1, 2]


def test_repeated_requests_do_not_duplicate():
    api, busy, go = FakeApi(2), threading.Event(), threading.Event()
    engine = FakeEngine(lambda _: (busy.set(), go.wait(5)))
    w = Worker(api.client, engine)
    w.start()
    w.submit(VIDEO)
    assert busy.wait(5)
    with api.lock:
        api.parts[2] = api._part(2)  # phần mới có lời trong lúc đang chạy
    for _ in range(5):
        w.submit(VIDEO)
    assert w.status() == {"running": VIDEO, "part": 0, "queue": [VIDEO]}
    go.set()
    assert w.wait_idle()
    assert api.uploads == [0, 1, 2]
    assert len(engine.spoken) == 3


def test_resumes_after_restart():
    api = FakeApi(4)
    for i in range(3):
        api.parts[i]["cues"] = True
    engine = FakeEngine()
    run(api, engine)
    assert [t for t, _ in engine.spoken] == ["Câu của phần 3."]


def test_deleted_while_running():
    api = FakeApi(3)
    engine = FakeEngine(lambda t: setattr(api, "deleted", "phần 1" in t))
    run(api, engine)
    assert api.uploads == [0]
    assert len(engine.spoken) == 2
    assert api.errors == []


def test_voice_changed_while_running():
    api = FakeApi(2)
    changed = []
    engine = FakeEngine(lambda t: changed or (changed.append(1), api.change_voice("Mai Anh")))
    run(api, engine)
    assert api.uploads == [0, 1]
    assert [v for _, v in engine.spoken] == ["Hải Đăng", "Mai Anh", "Mai Anh"]


def test_error_is_reported_and_worker_survives():
    api = FakeApi(1)
    broken = [True]

    def hook(_):
        if broken:
            raise RuntimeError("hỏng")

    engine = FakeEngine(hook)
    w = run(api, engine)
    assert api.errors == ["Tạo giọng phần 1: hỏng"]
    broken.clear()
    w.submit(VIDEO)
    assert w.wait_idle()
    assert api.uploads == [0]


def test_retries_when_backend_is_down_briefly():
    api = FakeApi(1)
    api.failures = 2
    run(api, FakeEngine())
    assert api.uploads == [0]


def test_unknown_voice_is_not_replaced():
    api = FakeApi(1, voice="Lạ")
    engine = FakeEngine()
    run(api, engine)
    assert engine.spoken == [] and "Lạ" in api.errors[0]
