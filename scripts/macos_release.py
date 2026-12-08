"""Signing, Sparkle appcast, and Homebrew cask helpers for Botto Desktop releases."""

from __future__ import annotations

import hashlib
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_REPO = "sreejithraman/Botto"
DEFAULT_TAP_REPO = "sreejithraman/homebrew-tap"
DEFAULT_SPARKLE_ACCOUNT = "botto"
APP_BUNDLE_NAME = "Botto.app"
SPARKLE_NS = "http://www.andymatuschak.org/xml-namespaces/sparkle"

SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
TEAM_ID_RE = re.compile(r"\(([A-Z0-9]{10})\)\s*$")


class ReleaseError(RuntimeError):
    """Raised when a release preflight, build, signing, or publish step fails."""


def validate_version(version: str) -> str:
    if not SEMVER_RE.fullmatch(version):
        raise ReleaseError(f"Expected X.Y.Z marketing version, got {version!r}")
    return version


def validate_build(build: str) -> str:
    if not build.isdigit() or int(build) <= 0:
        raise ReleaseError(f"Expected positive integer build number, got {build!r}")
    return str(int(build))


def validate_sha256(digest: str) -> str:
    normalized = digest.strip().lower()
    if not SHA256_RE.fullmatch(normalized):
        raise ReleaseError(f"Expected 64-character lowercase SHA-256 hex digest, got {digest!r}")
    return normalized


def validate_repo(repo: str) -> str:
    if not REPO_RE.fullmatch(repo):
        raise ReleaseError(f"Expected owner/repo GitHub slug, got {repo!r}")
    return repo


def release_tag(version: str, channel: str, build: str | None = None) -> str:
    validate_version(version)
    if channel == "beta":
        if not build:
            raise ReleaseError("Beta releases require --build")
        return f"v{version}-beta.{validate_build(build)}"
    if channel == "stable":
        return f"v{version}"
    raise ReleaseError(f"Unsupported channel {channel!r}")


def archive_filename(version: str, channel: str, build: str | None = None) -> str:
    validate_version(version)
    if channel == "beta":
        if not build:
            raise ReleaseError("Beta releases require --build")
        return f"Botto-{version}-beta.{validate_build(build)}.zip"
    if channel == "stable":
        return f"Botto-{version}.zip"
    raise ReleaseError(f"Unsupported channel {channel!r}")


def cask_filename(channel: str) -> str:
    if channel == "beta":
        return "botto@beta.rb"
    if channel == "stable":
        return "botto.rb"
    raise ReleaseError(f"Unsupported channel {channel!r}")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_checksum_file(artifact: Path, checksum_path: Path) -> str:
    if not artifact.is_file():
        raise ReleaseError(f"Missing release archive: {artifact}")
    if not checksum_path.is_file():
        raise ReleaseError(f"Missing checksum file: {checksum_path}")
    raw = checksum_path.read_text(encoding="utf-8").strip().splitlines()
    if not raw:
        raise ReleaseError(f"Empty checksum file: {checksum_path}")
    parts = raw[0].split()
    expected = validate_sha256(parts[0])
    if len(parts) >= 2 and Path(parts[1]).name != artifact.name:
        raise ReleaseError(f"Checksum file {checksum_path} names {parts[1]!r}, expected {artifact.name!r}")
    actual = sha256_file(artifact)
    if actual != expected:
        raise ReleaseError(f"SHA-256 mismatch for {artifact.name}: expected {expected}, got {actual}")
    return actual


def render_cask(
    *,
    channel: str,
    version: str,
    sha256: str,
    repo: str = DEFAULT_REPO,
    build: str | None = None,
    templates_dir: Path = REPO_ROOT / "scripts/homebrew",
) -> str:
    validate_version(version)
    digest = validate_sha256(sha256)
    validate_repo(repo)
    tag = release_tag(version, channel, build)

    template_name = "botto-beta.rb.template" if channel == "beta" else "botto.rb.template"
    template_path = templates_dir / template_name
    if not template_path.is_file():
        raise ReleaseError(f"Missing cask template: {template_path}")

    rendered = template_path.read_text(encoding="utf-8")
    replacements = {
        "@VERSION@": version,
        "@SHA256@": digest,
        "@REPO@": repo,
        "@TAG@": tag,
    }
    if channel == "beta":
        replacements["@BUILD@"] = validate_build(build or "")
    for needle, value in replacements.items():
        rendered = rendered.replace(needle, value)
    if "@" in re.sub(r'cask "botto@beta"', "", rendered):
        leftovers = re.findall(r"@[A-Z0-9_]+@", rendered)
        if leftovers:
            raise ReleaseError(f"Unreplaced template placeholders: {', '.join(leftovers)}")
    return rendered


def run_cmd(cmd: list[str], *, cwd: Path | None = None, capture: bool = False, env: dict[str, str] | None = None) -> str:
    result = subprocess.run(
        cmd,
        cwd=cwd,
        env=env,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
        check=False,
    )
    if result.returncode != 0:
        detail = ""
        if capture:
            detail = f"\nstdout:\n{result.stdout}\nstderr:\n{result.stderr}"
        raise ReleaseError(f"Command failed ({result.returncode}): {' '.join(cmd)}{detail}")
    return result.stdout if capture else ""


def detect_developer_id_team(signing_identity: str | None = None) -> tuple[str, str]:
    output = run_cmd(["security", "find-identity", "-v", "-p", "codesigning"], capture=True)
    matches = re.findall(r'"(Developer ID Application:[^"]+)"', output)
    if signing_identity:
        candidates = [m for m in matches if signing_identity in m]
    else:
        candidates = matches
    if not candidates:
        raise ReleaseError(
            "No valid 'Developer ID Application' certificate found in Keychain. "
            "Install one and set BOTTO_DEVELOPER_ID_IDENTITY."
        )
    identity = candidates[0]
    team_match = TEAM_ID_RE.search(identity)
    if not team_match:
        raise ReleaseError(f"Could not extract 10-character Team ID from identity {identity!r}")
    return identity, team_match.group(1)


def find_generate_appcast(explicit: Path | None = None) -> Path:
    if explicit is not None:
        if not explicit.is_file() or not os.access(explicit, os.X_OK):
            raise ReleaseError(f"generate_appcast is not executable: {explicit}")
        return explicit
    search_roots = [
        Path("/tmp/botto-sparkle-resolve"),
        Path(os.environ.get("RUNNER_TEMP", "/tmp")),
        Path.home() / "Library/Developer/Xcode/DerivedData",
    ]
    for root in search_roots:
        if not root.exists():
            continue
        for candidate in root.glob("**/SourcePackages/artifacts/sparkle/Sparkle/bin/generate_appcast"):
            if candidate.is_file() and os.access(candidate, os.X_OK):
                return candidate
    raise ReleaseError(
        "Could not find Sparkle's generate_appcast binary. Set BOTTO_GENERATE_APPCAST "
        "to the executable from the Sparkle release archive (see docs/releasing.md)."
    )


def verify_app_bundle(app_path: Path, *, expected_version: str, expected_build: str, expected_channel: str) -> None:
    if not app_path.is_dir():
        raise ReleaseError(f"Expected {APP_BUNDLE_NAME} at {app_path}")
    info_plist_path = app_path / "Contents/Info.plist"
    if not info_plist_path.is_file():
        raise ReleaseError(f"Missing Info.plist inside {app_path}")
    with info_plist_path.open("rb") as handle:
        info = plistlib.load(handle)

    if info.get("CFBundleName") != "Botto":
        raise ReleaseError(f"Expected CFBundleName='Botto', got {info.get('CFBundleName')!r}")
    if info.get("CFBundleShortVersionString") != expected_version:
        raise ReleaseError(
            f"Expected CFBundleShortVersionString={expected_version!r}, "
            f"got {info.get('CFBundleShortVersionString')!r}"
        )
    if info.get("CFBundleVersion") != expected_build:
        raise ReleaseError(
            f"Expected CFBundleVersion={expected_build!r}, got {info.get('CFBundleVersion')!r}"
        )
    if expected_channel == "beta" and info.get("BottoUpdateChannel") != "beta":
        raise ReleaseError(
            f"Expected BottoUpdateChannel='beta' for beta build, got {info.get('BottoUpdateChannel')!r}"
        )
    public_key = str(info.get("SUPublicEDKey", "")).strip()
    if not public_key or "PENDING_" in public_key:
        raise ReleaseError("SUPublicEDKey is missing or placeholder in built Botto.app Info.plist")

    t3_binary = app_path / "Contents/Resources/T3Engine/t3"
    if not t3_binary.is_file() or not os.access(t3_binary, os.X_OK):
        raise ReleaseError(f"Embedded T3 engine binary missing or non-executable: {t3_binary}")

    run_cmd(["codesign", "--verify", "--deep", "--strict", "--verbose=2", str(app_path)])
    run_cmd([str(t3_binary), "--version"], capture=True)


def verify_appcast_xml(appcast_path: Path, *, expected_zip_name: str, expected_channel: str) -> None:
    if not appcast_path.is_file():
        raise ReleaseError(f"Missing generated appcast: {appcast_path}")
    tree = ET.parse(appcast_path)
    root = tree.getroot()
    channel_elem = root.find("channel")
    if channel_elem is None:
        raise ReleaseError("Invalid appcast.xml: missing <channel>")

    matched = False
    for item in channel_elem.findall("item"):
        enclosure = item.find("enclosure")
        if enclosure is None:
            continue
        url = enclosure.attrib.get("url", "")
        if not url.endswith("/" + expected_zip_name):
            continue
        sig = enclosure.attrib.get(f"{{{SPARKLE_NS}}}edSignature", "").strip()
        if not sig:
            raise ReleaseError(f"Appcast enclosure for {expected_zip_name} is missing sparkle:edSignature")
        sparkle_channel = item.findtext(f"{{{SPARKLE_NS}}}channel")
        if expected_channel == "beta" and sparkle_channel != "beta":
            raise ReleaseError(f"Expected <sparkle:channel>beta</sparkle:channel> for {expected_zip_name}")
        if expected_channel == "stable" and sparkle_channel not in (None, ""):
            raise ReleaseError(
                f"Expected default (stable) channel for {expected_zip_name}, got {sparkle_channel!r}"
            )
        matched = True
        break

    if not matched:
        raise ReleaseError(f"Generated appcast.xml has no <enclosure> for {expected_zip_name}")


def generate_updated_appcast(
    *,
    zip_path: Path,
    channel: str,
    tag: str,
    repo: str,
    appcast_path: Path,
    generate_appcast_bin: Path,
    sparkle_account: str,
    ed_key_file: Path | None,
    release_notes: str | None = None,
) -> None:
    validate_repo(repo)
    if not zip_path.is_file():
        raise ReleaseError(f"Missing release zip: {zip_path}")

    with tempfile.TemporaryDirectory(prefix="botto-appcast-") as temp_str:
        feed_dir = Path(temp_str) / "feed"
        feed_dir.mkdir()
        if appcast_path.is_file():
            shutil.copy2(appcast_path, feed_dir / "appcast.xml")
        staged_zip = feed_dir / zip_path.name
        shutil.copy2(zip_path, staged_zip)
        if release_notes:
            notes_file = staged_zip.with_suffix(".txt")
            notes_file.write_text(release_notes.strip() + "\n", encoding="utf-8")

        cmd = [
            str(generate_appcast_bin),
            "--download-url-prefix",
            f"https://github.com/{repo}/releases/download/{tag}/",
            "--link",
            f"https://github.com/{repo}/releases/tag/{tag}",
            "--maximum-versions",
            "10",
        ]
        if release_notes:
            cmd.append("--embed-release-notes")
        if channel == "beta":
            cmd.extend(["--channel", "beta"])
        if ed_key_file is not None:
            cmd.extend(["--ed-key-file", str(ed_key_file)])
        else:
            cmd.extend(["--account", sparkle_account])
        cmd.append(str(feed_dir))

        run_cmd(cmd)
        generated = feed_dir / "appcast.xml"
        verify_appcast_xml(generated, expected_zip_name=zip_path.name, expected_channel=channel)
        appcast_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(generated, appcast_path)
