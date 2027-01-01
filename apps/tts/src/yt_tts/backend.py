"""Client gọi API lồng tiếng của apps/web."""

import json
import time
from collections.abc import Callable

import httpx

RETRY_DELAYS = (1, 3, 10)


class Gone(Exception):
    """Lồng tiếng hoặc phần đã bị xóa, hay phiên bản gửi lên đã cũ."""


class BackendError(Exception):
    pass


class Backend:
    def __init__(
        self,
        url: str,
        api_key: str,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._http = httpx.Client(
            base_url=f"{url.rstrip('/')}/api/videos", headers={"x-api-key": api_key}, timeout=60, transport=transport
        )
        self._sleep = sleep

    def _call(self, method: str, path: str, **kwargs) -> httpx.Response:
        """Gọi API, thử lại khi lỗi mạng hoặc lỗi 5xx."""
        error = ""
        for delay in (*RETRY_DELAYS, None):
            try:
                res = self._http.request(method, path, **kwargs)
            except httpx.TransportError as e:
                error = f"Không kết nối được backend: {e}"
            else:
                if res.is_success:
                    return res
                if res.status_code in (404, 409):
                    raise Gone(path)
                error = f"Backend trả về {res.status_code}: {res.text[:200]}"
                if res.status_code < 500:
                    break
            if delay is not None:
                self._sleep(delay)
        raise BackendError(error)

    def dubbing(self, video_id: str) -> dict:
        return self._call("GET", f"/{video_id}/dubbing").json()

    def script(self, video_id: str, part: int) -> dict:
        return self._call("GET", f"/{video_id}/dubbing/parts/{part}/script").json()

    def put_audio(self, video_id: str, part: int, script_rev: str, cues: list[dict], data: bytes) -> None:
        self._call(
            "PUT",
            f"/{video_id}/dubbing/parts/{part}/audio",
            data={"script_rev": script_rev, "cues": json.dumps(cues, ensure_ascii=False)},
            files={"audio": (f"{part}.webm", data, "audio/webm")},
        )

    def stop(self, video_id: str, error: str) -> None:
        self._call("POST", f"/{video_id}/dubbing/finish", json={"error": error})
