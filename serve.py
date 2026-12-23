#!/usr/bin/env python3
"""Static server for the snow globe, plus a tiny POST /__log beacon.

The page normally fetches everything once at load, so an access log cannot tell
a running session from a crashed one. The client posts a few lines after boot;
those print here as `CLIENT <ip> ...`.

    python3 serve.py [port]        # default 8124, binds 0.0.0.0
"""

import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8124


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_POST(self):
        if self.path.split("?", 1)[0] == "/__log":
            length = min(int(self.headers.get("Content-Length") or 0), 8192)
            body = self.rfile.read(length).decode("utf-8", "replace")
            for line in [l for l in body.splitlines() if l.strip()][:8]:
                print(f"CLIENT {self.client_address[0]} {line}", flush=True)
            self.send_response(204)
            self.end_headers()
            return
        self.send_error(404)

    def end_headers(self):
        if self.path.endswith((".html", ".js", ".mjs", ".css")):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"snow globe on http://0.0.0.0:{PORT}  root={ROOT}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
