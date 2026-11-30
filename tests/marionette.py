"""Minimal Firefox Marionette client (no dependencies) for headless smoke tests."""
import base64
import json
import os
import shutil
import socket
import subprocess
import tempfile
import time


class Browser:
    def __init__(self, width=412, height=915, port=2828):
        self.profile = tempfile.mkdtemp(prefix="split-ff-")
        with open(os.path.join(self.profile, "user.js"), "w") as f:
            f.write(f'user_pref("marionette.port", {port});\n'
                    'user_pref("datareporting.policy.dataSubmissionEnabled", false);\n'
                    'user_pref("browser.shell.checkDefaultBrowser", false);\n'
                    'user_pref("layout.css.devPixelsPerPx", "2");\n'
                    'user_pref("permissions.default.desktop-notification", 1);\n')
        self.proc = subprocess.Popen(
            ["firefox", "--headless", "--marionette", "--no-remote", "--profile", self.profile,
             f"--width={width}", f"--height={height}"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.sock = None
        for _ in range(120):
            try:
                self.sock = socket.create_connection(("127.0.0.1", port), timeout=60)
                break
            except OSError:
                time.sleep(0.25)
        if not self.sock:
            raise RuntimeError("could not connect to Firefox")
        self.buf = b""
        self._read()  # hello
        self.n = 0
        self.cmd("WebDriver:NewSession", {"capabilities": {}})
        self.cmd("WebDriver:SetWindowRect", {"width": width, "height": height})
        self.cmd("WebDriver:SetTimeouts", {"script": 30000, "pageLoad": 30000})

    def _read(self):
        while b":" not in self.buf:
            self.buf += self.sock.recv(65536)
        head, rest = self.buf.split(b":", 1)
        n = int(head)
        while len(rest) < n:
            rest += self.sock.recv(1 << 20)
        self.buf = rest[n:]
        return json.loads(rest[:n])

    def cmd(self, name, params=None):
        self.n += 1
        data = json.dumps([0, self.n, name, params or {}]).encode()
        self.sock.sendall(str(len(data)).encode() + b":" + data)
        _, _, err, res = self._read()
        if err:
            raise RuntimeError(f"{name}: {err.get('message')}")
        return res

    def get(self, url):
        self.cmd("WebDriver:Navigate", {"url": url})

    def js(self, script, *args):
        return self.cmd("WebDriver:ExecuteScript", {"script": script, "args": list(args)}).get("value")

    def js_async(self, script, *args):
        """script receives a `done` callback as its last argument."""
        return self.cmd("WebDriver:ExecuteAsyncScript", {"script": script, "args": list(args)}).get("value")

    def shot(self, path):
        data = self.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]
        with open(path, "wb") as f:
            f.write(base64.b64decode(data))

    def close(self):
        try:
            self.cmd("Marionette:Quit", {"flags": ["eForceQuit"]})
        except Exception:
            pass
        try:
            self.proc.wait(timeout=10)
        except Exception:
            self.proc.kill()
        shutil.rmtree(self.profile, ignore_errors=True)
