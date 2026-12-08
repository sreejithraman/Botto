#!/usr/bin/env python3
"""Stage a real Squirrel.Mac update on loopback and verify normal Quit installs it.

Set BOTTO_DEVELOPER_ID_IDENTITY and run on an Apple Silicon Mac via
`cd Desktop && npm run test:update`. The two signed fixture apps use a unique
bundle identifier, a disposable home and no notarization or publishing hook.
"""

import functools
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import importlib
import json
import os
from pathlib import Path
import plistlib
import socket
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from uuid import uuid4

lifecycle = importlib.import_module("check-botto-desktop-sigterm")
release = importlib.import_module("desktop-release")
desktop = Path(__file__).resolve().parents[1] / "Desktop"


def package(directory, bundle_id, feed, version, channel_config=None):
    output = directory / version
    config = {
        "extends": "./src/main/updates/packaging/release.yml",
        "appId": bundle_id,
        "extraMetadata": {"version": version},
        "directories": {"output": str(output)},
        "afterPack": None,
        "afterSign": None,
        "mac": {"identity": release.signing_identity(), "notarize": False, "additionalArguments": ["--timestamp=none"]},
        "publish": {"provider": "generic", "url": feed, "channel": "beta"},
    }
    if channel_config:
        # Directory targets need the same updater configuration as the release ZIP.
        config["extraResources"] = [{"from": str(channel_config), "to": "app-update.yml"}]
    config_path = directory / "builder.json"
    config_path.write_text(json.dumps(config))
    subprocess.run([desktop.parent / "node_modules/.bin/electron-builder", "--config", config_path,
                    "--mac", "dir" if channel_config else "zip", "--arm64", "--publish", "never"], cwd=desktop, check=True)
    app = output / "mac-arm64/Botto.app"
    assert plistlib.loads((app / "Contents/Info.plist").read_bytes())["CFBundleIdentifier"] == bundle_id
    assert feed in (app / "Contents/Resources/app-update.yml").read_text()
    return app


def asar_digest(app):
    return hashlib.sha256((app / "Contents/Resources/app.asar").read_bytes()).digest()


def exercise(directory, server):
    assert server.server_port not in (3774, 3775)
    feed = f"http://localhost:{server.server_port}/"
    bundle_id = f"com.sree.botto.update-test.{uuid4().hex}"
    target = package(directory, bundle_id, feed, "0.2.0-beta.2")
    source = package(directory, bundle_id, feed, "0.2.0-beta.1", target / "Contents/Resources/app-update.yml")
    expected = asar_digest(target)
    assert asar_digest(source) != expected
    swift = directory / "quit.swift"
    swift.write_text(lifecycle.QUIT_SOURCE)
    quit_app = directory / "quit"
    subprocess.run(["swiftc", str(swift), "-o", str(quit_app)], check=True)
    settings = directory / "user-data"
    settings.mkdir()
    engine = directory / "slow-engine"
    engine.write_text("""#!/bin/sh
[ "$1" = serve ] || exit 1
trap '' TERM
echo "$$" > "$BOTTO_DESKTOP_ENGINE_DATA/test-engine.pid"
echo "Pairing URL: http://127.0.0.1:$BOTTO_DESKTOP_ENGINE_PORT/pair#token=fixture"
exec /bin/sleep 180
""")
    engine.chmod(0o700)
    (settings / "engine.json").write_text(json.dumps({"executableOverride": str(engine)}))
    port = lifecycle.free_port()
    push_port = lifecycle.free_port()
    while push_port == port:
        push_port = lifecycle.free_port()
    assert {port, push_port}.isdisjoint({3774, 3775})
    env = {
        "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
        "BOTTO_DESKTOP_SERVICE": "engine",
        "BOTTO_DESKTOP_USER_DATA": str(settings),
        "BOTTO_DESKTOP_ENGINE_PORT": str(port),
        "BOTTO_DESKTOP_ENGINE_DATA": str(directory / "engine"),
        "BOTTO_DESKTOP_PUSH_PORT": str(push_port),
        "BOTTO_DESKTOP_PUSH_RELAY_URL": f"https://127.0.0.1:{server.server_port}",
        "BOTTO_DESKTOP_WORKSPACE_ROOT": str(directory / "workspace"),
    }
    with lifecycle.launch([source / "Contents/MacOS/Botto"], directory / "home", env, directory / "app.log") as app:
        staged = lifecycle.wait_for(lambda: "nativeUpdater.update-downloaded" in lifecycle.app_log(directory), timeout=120)
        assert staged, f"Squirrel did not stage the update.\n{lifecycle.app_log(directory)}"
        assert (directory / "engine/t3-push/bridge.json").is_file()
        engine_pid = int((directory / "engine/test-engine.pid").read_text())
        with socket.create_connection(("127.0.0.1", push_port), timeout=10) as registration:
            with subprocess.Popen([quit_app, str(app.pid)]) as quitting:
                assert registration.recv(1) == b"", "Quit left an active registration connection open"
                os.kill(engine_pid, 0)  # Still draining. Process exit cannot have closed this socket.
                assert not lifecycle.listening(push_port), "Quit still accepts notification registrations"
                assert quitting.wait(timeout=10) == 0
        print("Quit closed the running notification listener and its connection while the engine was stopping.", flush=True)
        assert lifecycle.exit_status(app, directory, timeout=15) == 0
        # Check before launch() cleanup can send a signal. Quit itself must trigger the install.
        def installed():
            try:
                return asar_digest(source) == expected
            except FileNotFoundError:
                return False  # ShipIt is replacing the source bundle.

        assert lifecycle.wait_for(installed, timeout=60), "Update not installed"
    subprocess.run(["codesign", "--verify", "--deep", "--strict", source], check=True)
    print("Normal Quit installed the signed beta.2 bundle after Squirrel staged it.", flush=True)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="botto-desktop-update-") as root:
        directory = Path(root).resolve()
        handler = functools.partial(SimpleHTTPRequestHandler, directory=str(directory / "0.2.0-beta.2"))
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                exercise(directory, server)
            finally:
                server.shutdown()
                thread.join()
