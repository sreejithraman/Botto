from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import threading
import unittest


CONFIG = Path(__file__).resolve().parents[2] / "Mobile/scripts/ci-cocoapods.curlrc"


class CocoaPodsDownloadsTests(unittest.TestCase):
    def test_retries_after_first_transfer_reaches_its_time_limit(self):
        attempts = []
        release_stalled_request = threading.Event()

        class ArchiveHandler(BaseHTTPRequestHandler):
            def do_GET(self):
                attempts.append(self.path)
                if len(attempts) == 1:
                    release_stalled_request.wait(10)
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"archive contents")

            def log_message(self, format, *args):
                pass

        options = dict(
            line.split(" = ", 1) for line in CONFIG.read_text().splitlines() if " = " in line
        )
        # Scale the retry window to a one-second transfer cap.
        retry_window = int(options["retry-max-time"]) // int(options["max-time"])
        with ThreadingHTTPServer(("127.0.0.1", 0), ArchiveHandler) as server:
            listener = threading.Thread(target=server.serve_forever, daemon=True)
            listener.start()
            try:
                result = subprocess.run(
                    [
                        "curl", "--disable", "--silent", "--config", str(CONFIG), "--noproxy", "*",
                        "--max-time", "1", "--retry-max-time", str(retry_window),
                        f"http://127.0.0.1:{server.server_port}/hermes-archive",
                    ],
                    capture_output=True,
                    timeout=12,
                )
            finally:
                release_stalled_request.set()
                server.shutdown()
                listener.join()

        self.assertEqual(result.returncode, 0, result.stderr.decode())
        self.assertEqual(result.stdout, b"archive contents")
        self.assertEqual(attempts, ["/hermes-archive", "/hermes-archive"])
