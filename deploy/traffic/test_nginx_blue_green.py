"""Offline Linux acceptance test (defaults to nginx on PATH).

    NGINX_BIN=/path/to/nginx python3 deploy/traffic/test_nginx_blue_green.py -v

Only the temporary foreground master receives signals. The client connects
via a private Unix socket and both synthetic origins bind to loopback.
"""

import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
import hashlib
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import signal
import socket
import subprocess
import tempfile
import threading
import time
import unittest


TIMEOUT = 5
WS_GUID = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def websocket_accept(key):
    return base64.b64encode(hashlib.sha1(key + WS_GUID).digest()).decode()


def mask(payload, key):
    return bytes(value ^ key[i % 4] for i, value in enumerate(payload))


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_args):
        pass

    def reply(self, status, body):
        self.send_response(status)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/ready":
            self.reply(200 if self.server.ready else 503, self.server.color)
            return
        if self.path != "/ws" or self.headers.get("Upgrade", "").lower() != "websocket":
            self.send_error(400)
            return
        self.send_response(101)
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        key = self.headers["Sec-WebSocket-Key"].encode()
        self.send_header("Sec-WebSocket-Accept", websocket_accept(key))
        self.end_headers()
        self.close_connection = True
        # The fixture exchanges two short, masked, unfragmented text frames.
        for _ in range(2):
            header = self.rfile.read(2)
            if len(header) != 2 or header[0] != 0x81 or not 128 <= header[1] < 254:
                return
            key = self.rfile.read(4)
            if len(key) != 4:
                return
            message = mask(self.rfile.read(header[1] - 128), key)
            echo = self.server.color + b":" + message
            self.wfile.write(bytes([0x81, len(echo)]) + echo)

    def do_POST(self):
        token = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.received.append(token)
        if self.path == "/drop":
            # Simulate a committed write whose response is lost.
            self.close_connection = True
            return
        if self.path != "/stream":
            self.reply(200, self.server.color + b":" + token)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(b"data: " + self.server.color + b" start\n\n")
        if self.server.release.wait(3 * TIMEOUT):
            self.wfile.write(b"data: " + self.server.color + b" tail\n\ndata: [DONE]\n\n")


def make_origin(color):
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.color = color
    server.ready = True
    server.received = []
    server.release = threading.Event()
    threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True).start()
    return server


@contextmanager
def request(front, path, body=None, headers=None):
    with closing(HTTPConnection("localhost", timeout=TIMEOUT)) as client:
        client.sock = socket.socket(socket.AF_UNIX)
        client.sock.settimeout(TIMEOUT)
        client.sock.connect(str(front))
        client.request("GET" if body is None else "POST", path, body, headers or {})
        with client.getresponse() as response:
            yield response, client.sock


class BlueGreenTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="nginx-bg-")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.front = self.root / "front.sock"
        self.blue = make_origin(b"blue")
        self.green = make_origin(b"green")
        for origin in (self.blue, self.green):
            self.addCleanup(origin.server_close)
            self.addCleanup(origin.shutdown)
            self.addCleanup(origin.release.set)

        self.command = [os.getenv("NGINX_BIN", "nginx"), "-p", str(self.root), "-e", "stderr"]
        self.prepare(self.blue)
        self.master = subprocess.Popen(self.command + ["-c", "nginx.conf"])
        self.addCleanup(self.stop_master)
        deadline = time.monotonic() + TIMEOUT
        while self.master.poll() is None and time.monotonic() < deadline:
            try:
                self.assert_active(self.blue)
                return
            except (FileNotFoundError, ConnectionRefusedError):
                time.sleep(0.01)
        self.fail("temporary nginx did not start")

    def stop_master(self):
        self.master.terminate()
        try:
            self.master.wait(timeout=TIMEOUT)
        except subprocess.TimeoutExpired:
            self.master.kill()
            self.master.wait()
            self.fail("temporary nginx did not terminate")

    def prepare(self, origin, extra=""):
        with closing(HTTPConnection("127.0.0.1", origin.server_port, timeout=TIMEOUT)) as conn:
            conn.request("GET", "/ready")
            with conn.getresponse() as response:
                if (response.status, response.read()) != (200, origin.color):
                    raise ValueError("candidate unhealthy")

        standby = self.green if origin is self.blue else self.blue
        candidate = self.root / "candidate.conf"
        candidate.write_text(f"""
daemon off;
pid nginx.pid;
error_log stderr crit;
events {{}}
http {{
    access_log off;
    client_body_temp_path body;
    proxy_temp_path proxy;
    fastcgi_temp_path fastcgi;
    uwsgi_temp_path uwsgi;
    scgi_temp_path scgi;
    upstream fixture {{
        server 127.0.0.1:{origin.server_port};
        server 127.0.0.1:{standby.server_port} backup;
    }}
    server {{
        listen "unix:{self.front}";
        {extra}
        location / {{
            proxy_pass http://fixture;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection $http_connection;
            proxy_buffering off;
            proxy_next_upstream off;
        }}
    }}
}}
""")
        result = subprocess.run(
            self.command + ["-t", "-q", "-c", candidate.name],
            stderr=subprocess.PIPE, text=True, timeout=TIMEOUT,
        )
        if result.returncode:
            raise ValueError(result.stderr)
        candidate.replace(self.root / "nginx.conf")

    def assert_active(self, origin):
        with request(self.front, "/ready") as (response, _):
            self.assertEqual((response.status, response.read()), (200, origin.color))

    def assert_echo(self, sock, stream, color, message):
        key = os.urandom(4)
        sock.sendall(bytes([0x81, 128 + len(message)]) + key + mask(message, key))
        expected = color + b":" + message
        self.assertEqual(stream.read(2), bytes([0x81, len(expected)]))
        self.assertEqual(stream.read(len(expected)), expected)

    def pump_posts(self, old, new, started):
        deadline = time.monotonic() + TIMEOUT
        consecutive = 0
        count = 0
        while time.monotonic() < deadline:
            token = old.color + b"-" + str(count).encode()
            with request(self.front, "/write", token) as (response, _):
                self.assertEqual(response.status, 200)
                color, echoed = response.read().split(b":", 1)
                self.assertEqual(echoed, token)
                self.expected[color].append(token)
            count += 1
            if count == 1:
                self.assertEqual(color, old.color)
                started.set()
            # Old and new workers can both accept during a graceful reload.
            consecutive = consecutive + 1 if color == new.color else 0
            if consecutive == 12:
                return count
            time.sleep(0.01)
        self.fail(f"traffic did not settle on {new.color!r}")

    def cross_reload(self, old, new):
        key = base64.b64encode(os.urandom(16))
        headers = {
            "Upgrade": "websocket",
            "Connection": "Upgrade",
            "Sec-WebSocket-Version": "13",
            "Sec-WebSocket-Key": key.decode(),
        }
        token = old.color + b"-stream"
        self.expected[old.color].append(token)
        with (
            request(self.front, "/stream", token) as (sse, _),
            request(self.front, "/ws", headers=headers) as (ws, sock),
            sock.makefile("rb") as frames,
        ):
            self.assertEqual(sse.status, 200)
            self.assertEqual(sse.getheader("Content-Type"), "text/event-stream")
            self.assertEqual(sse.readline(), b"data: " + old.color + b" start\n")
            self.assertEqual(sse.readline(), b"\n")
            self.assertEqual(ws.status, 101)
            self.assertEqual(ws.getheader("Upgrade").lower(), "websocket")
            self.assertEqual(ws.getheader("Sec-WebSocket-Accept"), websocket_accept(key))
            self.assert_echo(sock, frames, old.color, b"before")

            started = threading.Event()
            with ThreadPoolExecutor(max_workers=1) as pool:
                posts = pool.submit(self.pump_posts, old, new, started)
                self.assertTrue(started.wait(TIMEOUT))
                self.prepare(new)
                self.master.send_signal(signal.SIGHUP)
                count = posts.result(timeout=TIMEOUT)

            self.assert_active(new)
            self.assert_echo(sock, frames, old.color, b"after")
            old.release.set()
            self.assertEqual(sse.read(), b"data: " + old.color + b" tail\n\ndata: [DONE]\n\n")
            print(f"{old.color.decode()} -> {new.color.decode()}: {count} POSTs", flush=True)

    def test_cutover_and_rollback(self):
        self.expected = {b"blue": [], b"green": []}
        self.cross_reload(self.blue, self.green)
        self.cross_reload(self.green, self.blue)
        for origin in (self.blue, self.green):
            self.assertCountEqual(origin.received, self.expected[origin.color])

    def test_lost_response_does_not_replay_post(self):
        with request(self.front, "/drop", b"committed") as (response, _):
            self.assertEqual(response.status, 502)
            response.read()
        self.assertEqual(self.blue.received, [b"committed"])
        self.assertEqual(self.green.received, [])

    def test_bad_candidates_leave_blue_active(self):
        config = self.root / "nginx.conf"
        original = config.read_bytes()
        self.green.ready = False
        with self.assertRaisesRegex(ValueError, "candidate unhealthy"):
            self.prepare(self.green)
        self.assertEqual(config.read_bytes(), original)
        self.assert_active(self.blue)

        self.green.ready = True
        with self.assertRaisesRegex(ValueError, "invalid_directive"):
            self.prepare(self.green, "invalid_directive;")
        self.assertEqual(config.read_bytes(), original)
        self.assert_active(self.blue)


if __name__ == "__main__":
    unittest.main()
