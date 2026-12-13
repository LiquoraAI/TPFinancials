"""One local HTTP request per systemd socket connection, behind nginx."""
import fcntl
import json
import socket
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path

STATE = Path("state")
COOLDOWN = 3600


def refresh():
    with (STATE / "refresh.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 409, "busy"
        stamp = STATE / "manual-attempt"
        if stamp.exists() and time.time() - stamp.stat().st_mtime < COOLDOWN:
            return 429, "recent"
        stamp.touch()
        path = STATE / "data.js"
        before = path.read_bytes()
        try:
            subprocess.run([sys.executable, "refresh.py"], check=True, timeout=570)
        except (subprocess.SubprocessError, OSError):
            stamp.touch()
            return 502, "failed"
        return 200, "updated" if before != path.read_bytes() else "unchanged"


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/tp/refresh" or self.headers.get("X-TP-Refresh") != "1":
            self.send_error(403)
            return
        code, status = refresh()
        body = json.dumps({"status": status}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        if code == 429:
            remaining = COOLDOWN - (time.time() - (STATE / "manual-attempt").stat().st_mtime)
            self.send_header("Retry-After", str(max(1, int(remaining)+1)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    with socket.socket(fileno=0) as conn:
        conn.settimeout(10)
        Handler(conn, ("localhost", 0), None)
