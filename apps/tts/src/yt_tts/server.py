"""HTTP API của service. Cố ý không trả header CORS để trang web lạ không gọi được."""

import hmac

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from .backend import Backend, BackendError, Gone
from .worker import Engine, Worker


class SynthesizeRequest(BaseModel):
    videoId: str = Field(pattern=r"^[A-Za-z0-9_-]{11}$")


def create_app(api_key: str, backend: Backend, engine: Engine, worker: Worker) -> FastAPI:
    if not api_key:
        raise ValueError("Thiếu API_KEY")

    def require_key(x_api_key: str = Header(default="")) -> None:
        if not hmac.compare_digest(x_api_key.encode(), api_key.encode()):
            raise HTTPException(401, "unauthorized")

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/health")
    def health() -> dict:
        return {"ok": True, "ready": getattr(engine, "ready", True)}

    @app.get("/voices", dependencies=[Depends(require_key)])
    def voices() -> dict:
        return {"voices": _voices(engine)}

    @app.get("/status", dependencies=[Depends(require_key)])
    def status() -> dict:
        return worker.status()

    @app.post("/synthesize", status_code=202, dependencies=[Depends(require_key)])
    def synthesize(body: SynthesizeRequest) -> dict:
        try:
            voice = backend.dubbing(body.videoId)["voice"]
        except Gone:
            raise HTTPException(404, "Video chưa có lồng tiếng") from None
        except BackendError as e:
            raise HTTPException(502, str(e)) from None
        if voice not in _voices(engine):
            raise HTTPException(400, f"Giọng “{voice}” không có trong danh sách")
        worker.submit(body.videoId)
        return worker.status()

    return app


def _voices(engine: Engine) -> list[str]:
    try:
        return engine.voices()
    except RuntimeError as e:
        raise HTTPException(503, str(e)) from None
