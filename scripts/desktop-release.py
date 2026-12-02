#!/usr/bin/env python3
"""Build local macOS release assets, or print their W17 publication destinations."""

import argparse
import importlib
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET

mac = importlib.import_module("mac-release")
ROOT = Path(__file__).resolve().parents[1]
DESKTOP = ROOT / "Desktop"


def release_plan(channel, version, build):
    ns = f"{{{mac.SPARKLE_NS}}}"
    release_version = tuple(map(int, mac.validate_version(version).split(".")))
    for item in ET.parse(ROOT / "appcast.xml").findall("./channel/item"):
        shipped_build = int(item.findtext(ns + "version"))
        if int(build) <= shipped_build:
            raise mac.ReleaseError(f"--build must be greater than the shipped Sparkle build ({shipped_build})")
        shipped_version = item.findtext(ns + "shortVersionString")
        shipped_numbers = tuple(map(int, mac.validate_version(shipped_version).split(".")))
        shipped_stable = not item.findtext(ns + "channel")
        if release_version < shipped_numbers or (release_version == shipped_numbers and shipped_stable):
            raise mac.ReleaseError(f"Expected a newer release than the shipped version {shipped_version}")
    tag = mac.release_tag(version, channel, build)
    archive = mac.archive_filename(version, channel, build)
    repo = mac.DEFAULT_REPO
    updater_channel = "beta" if channel == "beta" else "latest"
    return {
        "release": f"{repo}/releases/tag/{tag}",
        "releaseType": "prerelease" if channel == "beta" else "release",
        "updaterChannel": updater_channel,
        "assets": [archive, f"{archive}.sha256", f"{archive}.blockmap", f"{updater_channel}-mac.yml"],
        "appcast": f"{repo}:main/appcast.xml",
        "cask": f"{mac.DEFAULT_TAP_REPO}:main/Casks/{mac.cask_filename(channel)}",
    }


def package(args, plan):
    channel = args.channel
    tag = mac.release_tag(args.version, channel, args.build)
    output = (args.output_dir or ROOT / ".artifacts" / f"desktop-{tag}").resolve()
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise mac.ReleaseError(f"Use an empty release output directory: {output}")
    tool_path = os.environ.get("BOTTO_GENERATE_APPCAST")
    generator = mac.find_generate_appcast(Path(tool_path) if tool_path else None)
    key_path = os.environ.get("BOTTO_SPARKLE_KEY_FILE")
    if key_path and not Path(key_path).is_file():
        raise mac.ReleaseError("Missing Sparkle private key file at BOTTO_SPARKLE_KEY_FILE")
    owner, repo = mac.DEFAULT_REPO.split("/")
    config = {
        "extends": "./src/main/updates/packaging/release.yml",
        "directories": {"output": str(output)},
        "extraMetadata": {"version": tag[1:]},
        "mac": {
            "bundleShortVersion": args.version, "bundleVersion": args.build,
            "extendInfo": {"BottoUpdateChannel": channel},
        },
        "publish": {
            "provider": "github", "owner": owner, "repo": repo,
            "channel": plan["updaterChannel"],
        },
    }
    with tempfile.TemporaryDirectory(prefix="botto-desktop-build-") as temp:
        config_path = Path(temp) / "release.json"
        config_path.write_text(json.dumps(config))
        mac.run_cmd(["npm", "run", "build"], cwd=DESKTOP)
        mac.run_cmd([str(DESKTOP.parent / "node_modules/.bin/electron-builder"), "--config", str(config_path),
                     "--mac", "zip", "--arm64", "--publish", "never"], cwd=DESKTOP)

    archive = output / plan["assets"][0]
    app = output / "mac-arm64/Botto.app"
    mac.verify_app_bundle(app, expected_version=args.version, expected_build=args.build, expected_channel=channel)
    digest = mac.sha256_file(archive)
    (output / f"{archive.name}.sha256").write_text(f"{digest}  {archive.name}\n")
    for name in plan["assets"]:
        if not (output / name).is_file():
            raise mac.ReleaseError(f"Missing release asset: {name}")
    appcast = output / "appcast.xml"
    shutil.copyfile(ROOT / "appcast.xml", appcast)
    mac.generate_updated_appcast(
        zip_path=archive, channel=channel, tag=tag, repo=mac.DEFAULT_REPO, appcast_path=appcast,
        generate_appcast_bin=generator, sparkle_account=mac.DEFAULT_SPARKLE_ACCOUNT,
        ed_key_file=Path(key_path) if key_path else None,
    )
    (output / mac.cask_filename(channel)).write_text(mac.render_cask(
        channel=channel, version=args.version, build=args.build, sha256=digest,
    ))
    print(f"Local release assets: {output}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="print the publication plan without writing files")
    mode.add_argument("--package", action="store_true", help="sign, notarize and stage assets locally")
    parser.add_argument("--channel", choices=("stable", "beta"), default="beta")
    parser.add_argument("--version", default="0.2.0")
    parser.add_argument("--build", default="2")
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    args.build = mac.validate_build(args.build)
    plan = release_plan(args.channel, args.version, args.build)
    if args.package:
        package(args, plan)
    print(json.dumps(plan, indent=2))


if __name__ == "__main__":
    try:
        main()
    except mac.ReleaseError as error:
        sys.exit(str(error))
