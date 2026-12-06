#!/usr/bin/env python3
"""PARS — Pardus Akıllı Okul Yönetim Sistemi Masaüstü ve Yerel Ağ Başlatıcısı."""

import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser


def _find_free_port(preferred: int = 8000) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex(("127.0.0.1", preferred)) != 0:
            return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("192.0.2.1", 80))
            return str(s.getsockname()[0])
    except Exception:
        return "127.0.0.1"


def _setup_environment() -> Path:
    root_dir = Path(__file__).resolve().parent
    backend_dir = root_dir / "backend"
    if not backend_dir.exists():
        backend_dir = root_dir.parent / "backend"

    if str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))

    if "POYS_DATABASE_PATH" not in os.environ:
        data_dir = Path.home() / ".local" / "share" / "poys"
        data_dir.mkdir(parents=True, exist_ok=True)
        os.environ["POYS_DATABASE_PATH"] = str(data_dir / "poys.db")

    if "POYS_FRONTEND_DIST_DIR" not in os.environ:
        for candidate in (
            root_dir / "frontend" / "dist",
            root_dir.parent / "frontend" / "dist",
            Path("/opt/poys/frontend/dist"),
        ):
            if (candidate / "index.html").exists():
                os.environ["POYS_FRONTEND_DIST_DIR"] = str(candidate)
                break

    return backend_dir


def _wait_for_health(port: int, timeout_s: float = 15.0) -> bool:
    url = f"http://127.0.0.1:{port}/api/health"
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.25)
    return False


def main() -> None:
    _setup_environment()
    import uvicorn
    from app.main import app

    host = os.environ.get("POYS_HOST", "0.0.0.0")
    preferred_port = int(os.environ.get("POYS_PORT", "8000"))
    port = _find_free_port(preferred_port)

    config = uvicorn.Config(app, host=host, port=port, log_level="warning")
    server = uvicorn.Server(config)

    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    if not _wait_for_health(port):
        print("HATA: PARS sunucusu başlatılamadı.", file=sys.stderr)
        sys.exit(1)

    local_url = f"http://127.0.0.1:{port}"
    lan_ip = _get_lan_ip()
    print(f"PARS çalışıyor -> Yerel: {local_url} | Okul Ağı: http://{lan_ip}:{port}")

    def _shutdown(_sig, _frame) -> None:
        server.should_exit = True
        sys.exit(0)

    signal.signal(signal.SIGINT, _shutdown)
    signal.signal(signal.SIGTERM, _shutdown)

    # 1) PyWebView kuruluysa yerel masaüstü penceresi aç
    try:
        import webview  # type: ignore

        webview.create_window(
            "PARS — Pardus Akıllı Okul Yönetim Sistemi",
            local_url,
            width=1280,
            height=820,
            min_size=(960, 640),
        )
        webview.start()
        server.should_exit = True
        return
    except ImportError:
        pass

    # 2) Chromium / Chrome app modu veya varsayılan tarayıcı
    browser_bin = shutil.which("chromium") or shutil.which("google-chrome")
    if browser_bin:
        subprocess.Popen([browser_bin, f"--app={local_url}"])
    else:
        webbrowser.open(local_url)

    try:
        while thread.is_alive():
            time.sleep(0.5)
    except KeyboardInterrupt:
        server.should_exit = True


if __name__ == "__main__":
    main()
