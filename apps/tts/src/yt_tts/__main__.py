import logging
import os
import shutil
import sys

import uvicorn

from .backend import Backend
from .engine import DongLaoEngine
from .server import create_app
from .worker import Worker

HOST = "127.0.0.1"  # chỉ máy này gọi được


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    url, key = os.environ.get("BACKEND_URL", ""), os.environ.get("API_KEY", "")
    if not url or not key:
        sys.exit("Thiếu BACKEND_URL hoặc API_KEY. Hãy tạo apps/tts/.env và chạy: uv run --env-file .env yt-tts")
    if not shutil.which("ffmpeg"):
        sys.exit("Không tìm thấy ffmpeg. Cài bằng: brew install ffmpeg")
    backend, engine = Backend(url, key), DongLaoEngine()
    worker = Worker(backend, engine)
    worker.start()
    uvicorn.run(create_app(key, backend, engine, worker), host=HOST, port=int(os.environ.get("PORT") or 8765))


if __name__ == "__main__":
    main()
