#!/usr/bin/env python3
"""CrypTelescope local HTTP & SSE server (Python 3 stdlib only, 100% offline)."""
from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import queue
import sys
import threading
import traceback
from urllib.parse import parse_qs, urlparse
import webbrowser

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT / "backend") not in sys.path:
    sys.path.insert(0, str(ROOT / "backend"))

from crypto_engine import __version__
from crypto_engine.algorithms import ALGO_REGISTRY, execute_factorization
from crypto_engine.arena import compute_complexity_landscape, get_defense_acts, run_arena_race
from crypto_engine.attacks import run_batch_gcd_attack, run_weak_key_exploit, run_wiener_attack
from crypto_engine.primes import generate_semiprime
from crypto_engine.shor import run_shor_simulation

DIST_DIR = ROOT / "web" / "dist"


def _json_bytes(obj) -> bytes:
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


class ObservatoryHandler(BaseHTTPRequestHandler):
    server_version = f"CrypTelescope/{__version__}"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        if len(args) > 1 and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)

    def _cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, data, status: int = 200) -> None:
        body = _json_bytes(data)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors_headers()
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        if length > 2_000_000:
            raise ValueError("请求体过大")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            if path == "/api/health":
                algos = [
                    {k: v for k, v in meta.items() if k not in ("fn", "crt_fn")}
                    for meta in ALGO_REGISTRY.values()
                ]
                self._send_json({
                    "ok": True,
                    "version": __version__,
                    "algorithms": algos,
                    "defense_acts": get_defense_acts(),
                })
                return

            if path == "/api/landscape":
                bench = qs.get("benchmark", ["0"])[0] in ("1", "true", "yes")
                self._send_json(compute_complexity_landscape(run_live_benchmarks=bench))
                return

            if path == "/api/arena/stream":
                self._handle_arena_sse(qs)
                return

            self._serve_static(path)
        except Exception as exc:
            traceback.print_exc()
            self._send_json({"error": str(exc)}, status=400)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            body = self._read_json()

            if path == "/api/sample":
                res = generate_semiprime(
                    bits=int(body.get("bits", 28)),
                    profile=str(body.get("profile", "balanced")),
                    seed=int(body.get("seed", 42)),
                )
                self._send_json(res)
                return

            if path == "/api/factor":
                res = execute_factorization(
                    n_str=str(body.get("n", "")),
                    algorithm=str(body.get("algorithm", "rho")),
                    params=body.get("params") or {},
                    seed=int(body.get("seed", 42)),
                    time_limit=min(10.0, max(0.2, float(body.get("time_limit", 4.0)))),
                    max_ops=min(2_000_000, max(1000, int(body.get("max_ops", 1_500_000)))),
                    known_p=body.get("known_p"),
                    known_q=body.get("known_q"),
                )
                self._send_json(res)
                return

            if path == "/api/arena/race":
                res = run_arena_race(
                    n_str=str(body.get("n", "")),
                    algorithms=body.get("algorithms") or list(ALGO_REGISTRY.keys()),
                    seed=int(body.get("seed", 42)),
                    time_limit=float(body.get("time_limit", 3.0)),
                    max_ops=int(body.get("max_ops", 250_000)),
                    params=body.get("params") or {},
                )
                self._send_json(res)
                return

            if path == "/api/attack/batch-gcd":
                res = run_batch_gcd_attack(
                    fleet_size=int(body.get("fleet_size", 16)),
                    bits=int(body.get("bits", 64)),
                    seed=int(body.get("seed", 42)),
                    plaintext=str(body.get("plaintext", "课程汇报定于周五下午三点举行。")),
                    custom_moduli=body.get("custom_moduli"),
                )
                self._send_json(res)
                return

            if path == "/api/attack/wiener":
                res = run_wiener_attack(
                    bits=int(body.get("bits", 96)),
                    seed=int(body.get("seed", 42)),
                    plaintext=str(body.get("plaintext", "课程汇报定于周五下午三点举行。")),
                    custom_n=body.get("custom_n"),
                    custom_e=body.get("custom_e"),
                )
                self._send_json(res)
                return

            if path == "/api/attack/weak":
                res = run_weak_key_exploit(
                    weakness=str(body.get("weakness", "close")),
                    bits=int(body.get("bits", 80)),
                    seed=int(body.get("seed", 42)),
                    plaintext=str(body.get("plaintext", "课程汇报定于周五下午三点举行。")),
                )
                self._send_json(res)
                return

            if path == "/api/shor":
                res = run_shor_simulation(
                    n=int(body.get("n", 21)),
                    a=int(body.get("a", 2)),
                    q_bits=body.get("q_bits"),
                    x0=int(body.get("x0", 0)),
                )
                self._send_json(res)
                return

            self._send_json({"error": f"未知接口: {path}"}, status=404)
        except ValueError as exc:
            self._send_json({"error": str(exc)}, status=400)
        except Exception as exc:
            traceback.print_exc()
            self._send_json({"error": f"{type(exc).__name__}: {exc}"}, status=500)

    def _handle_arena_sse(self, qs: dict[str, list[str]]) -> None:
        n_str = qs.get("n", [""])[0].strip()
        if not n_str or not n_str.isdigit():
            self._send_json({"error": "请提供有效的十进制大整数 n"}, status=400)
            return
        algos_raw = qs.get("algorithms", [""])[0]
        algos = [a for a in algos_raw.split(",") if a] if algos_raw else list(ALGO_REGISTRY.keys())
        seed = int(qs.get("seed", ["42"])[0])
        time_limit = min(8.0, max(0.2, float(qs.get("time_limit", ["3.0"])[0])))
        max_ops = min(500_000, max(1000, int(qs.get("max_ops", ["250000"])[0])))

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self._cors_headers()
        self.end_headers()

        q: queue.Queue[dict | None] = queue.Queue()

        def run_worker():
            try:
                run_arena_race(
                    n_str=n_str,
                    algorithms=algos,
                    seed=seed,
                    time_limit=time_limit,
                    max_ops=max_ops,
                    event_cb=lambda ev: q.put(ev),
                )
            except Exception as exc:
                q.put({"type": "error", "error": str(exc)})
            finally:
                q.put(None)

        threading.Thread(target=run_worker, daemon=True).start()

        try:
            while True:
                item = q.get(timeout=15.0)
                if item is None:
                    break
                payload = f"data: {json.dumps(item, ensure_ascii=False)}\n\n".encode("utf-8")
                self.wfile.write(payload)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, queue.Empty):
            pass

    def _serve_static(self, req_path: str) -> None:
        if not DIST_DIR.exists():
            msg = "前端尚未构建，请先运行 npm run build。".encode("utf-8")
            self.send_response(503)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)
            return

        rel = req_path.lstrip("/") or "index.html"
        target = (DIST_DIR / rel).resolve()
        if not str(target).startswith(str(DIST_DIR.resolve())) or not target.is_file():
            target = DIST_DIR / "index.html"

        data = target.read_bytes()
        ctype, _ = mimetypes.guess_type(str(target))
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype = f"{ctype}; charset=utf-8"

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache" if target.name == "index.html" else "public, max-age=86400")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


def main() -> None:
    parser = argparse.ArgumentParser(description="CrypTelescope RSA Factorization Observatory Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    httpd = ThreadingHTTPServer((args.host, args.port), ObservatoryHandler)
    url = f"http://{args.host}:{args.port}"
    print(f"CrypTelescope Observatory running at {url}")
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down CrypTelescope...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
