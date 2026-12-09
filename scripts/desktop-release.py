#!/usr/bin/env python3
"""Build local macOS release assets, or print their W17 publication destinations."""

import argparse
import json
import os
from pathlib import Path
import plistlib
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile

import macos_release as mac
ROOT = Path(__file__).resolve().parents[1]
DESKTOP = ROOT / "Desktop"
BUNDLE_ID = "com.sree.botto.mac"
SHIPPED_TEAM_ID = "K6239Y94G5"
# The public key in the published SwiftUI beta.1 bundle.
SHIPPED_SPARKLE_KEY = "zbTM0ULfizspD3tHs18HlVImI3PlS6wKDGbzBZuLaao="
SPARKLE = f"{{{mac.SPARKLE_NS}}}"


def release_plan(channel, version, build):
    release_version = tuple(map(int, mac.validate_version(version).split(".")))
    for item in ET.parse(ROOT / "appcast.xml").findall("./channel/item"):
        shipped_build = int(item.findtext(SPARKLE + "version"))
        if int(build) <= shipped_build:
            raise mac.ReleaseError(f"--build must be greater than the shipped Sparkle build ({shipped_build})")
        shipped_version = item.findtext(SPARKLE + "shortVersionString")
        shipped_numbers = tuple(map(int, mac.validate_version(shipped_version).split(".")))
        shipped_stable = not item.findtext(SPARKLE + "channel")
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


def signing_identity():
    selector = os.environ.get("BOTTO_DEVELOPER_ID_IDENTITY", "").strip()
    if not selector:
        raise mac.ReleaseError("Set BOTTO_DEVELOPER_ID_IDENTITY to the Developer ID Application name or Team ID in Keychain")
    identity, team = mac.detect_developer_id_team(selector)
    if team != SHIPPED_TEAM_ID:
        raise mac.ReleaseError(f"Botto updates must use the shipped Developer ID team {SHIPPED_TEAM_ID}")
    return identity.removeprefix("Developer ID Application: ")


def rehearsal_key(path):
    # Sparkle accepts a base64 Ed25519 seed file. Keep the ephemeral key out of Keychain and the output.
    return mac.run_cmd(["node", "--input-type=module", "-e", """
        import { generateKeyPairSync } from 'node:crypto';
        import { writeFileSync } from 'node:fs';
        const { d, x } = generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' });
        writeFileSync(process.argv[1], Buffer.from(d, 'base64url').toString('base64'), { mode: 0o600 });
        console.log(Buffer.from(x, 'base64url').toString('base64'));
    """, str(path)], capture=True).strip()


def package(args, plan):
    channel = args.channel
    tag = mac.release_tag(args.version, channel, args.build)
    suffix = "-rehearsal" if args.ad_hoc else ""
    output = (args.output_dir or ROOT / ".artifacts" / f"desktop-{tag}{suffix}").resolve()
    if output.exists() and (not output.is_dir() or any(output.iterdir())):
        raise mac.ReleaseError(f"Use an empty release output directory: {output}")
    release_notes = args.release_notes_file.read_text(encoding="utf-8") if args.release_notes_file else None
    identity = None if args.ad_hoc else signing_identity()
    if not args.ad_hoc and not os.environ.get("BOTTO_NOTARY_PROFILE") and not shutil.which("asc"):
        raise mac.ReleaseError("Set BOTTO_NOTARY_PROFILE or provide the authenticated asc CLI")
    tool_path = os.environ.get("BOTTO_GENERATE_APPCAST")
    if not tool_path:
        raise mac.ReleaseError("Set BOTTO_GENERATE_APPCAST to Sparkle 2.9.6's generate_appcast (see docs/releasing.md)")
    generator = Path(tool_path)
    if not generator.is_file() or not os.access(generator, os.X_OK):
        raise mac.ReleaseError(f"generate_appcast is not executable: {generator}")
    key_path = None if args.ad_hoc else os.environ.get("BOTTO_SPARKLE_KEY_FILE")
    if key_path and not Path(key_path).is_file():
        raise mac.ReleaseError("Missing Sparkle private key file at BOTTO_SPARKLE_KEY_FILE")
    owner, repo = mac.DEFAULT_REPO.split("/")
    config = {
        "extends": "./src/main/updates/packaging/release.yml",
        "directories": {"output": str(output)},
        "extraMetadata": {"version": tag[1:]},
        "mac": {
            "identity": identity,
            "bundleShortVersion": args.version, "bundleVersion": args.build,
            "extendInfo": {"BottoUpdateChannel": channel, "SUPublicEDKey": SHIPPED_SPARKLE_KEY},
        },
        "publish": {
            "provider": "github", "owner": owner, "repo": repo,
            "channel": plan["updaterChannel"],
        },
    }
    build_env = os.environ.copy()
    with tempfile.TemporaryDirectory(prefix="botto-desktop-build-") as directory:
        temp = Path(directory)
        if args.ad_hoc:
            key_path = temp / "sparkle-seed"
            # Reset the ad-hoc signature as fuses are flipped, without a Keychain identity lookup.
            config.update(afterSign=None, forceCodeSigning=False, electronFuses={"resetAdHocDarwinSignature": True})
            config["mac"]["hardenedRuntime"] = False
            config["mac"]["extendInfo"].update(
                SUPublicEDKey=rehearsal_key(key_path),
                LSEnvironment={
                    "BOTTO_DESKTOP_SERVICE": "fake",
                    "BOTTO_DESKTOP_USER_DATA": str(output / "rehearsal-user-data"),
                    "BOTTO_DISABLE_UPDATES": "1",
                },
            )
            # Never import or auto-select a Developer ID in a credential-free run.
            build_env = {key: value for key, value in build_env.items()
                         if not key.startswith(("CSC_", "APPLE_", "BOTTO_NOTARY_"))}
            build_env["CSC_IDENTITY_AUTO_DISCOVERY"] = "false"
        config_path = temp / "release.json"
        config_path.write_text(json.dumps(config))
        mac.run_cmd(["npm", "run", "build"], cwd=DESKTOP, env=build_env)
        mac.run_cmd([str(DESKTOP.parent / "node_modules/.bin/electron-builder"), "--config", str(config_path),
                     "--mac", "zip", "--arm64", "--publish", "never"], cwd=DESKTOP, env=build_env)
        stage_drafts(args, plan, tag, output, generator, Path(key_path) if key_path else None, release_notes)
    label = "Rehearsal-only" if args.ad_hoc else "Local release"
    print(f"{label} assets: {output}", flush=True)


def stage_drafts(args, plan, tag, output, generator, key_path, release_notes):
    archive = output / plan["assets"][0]
    app = output / "mac-arm64/Botto.app"
    mac.verify_app_bundle(app, expected_version=args.version, expected_build=args.build, expected_channel=args.channel)
    digest = mac.sha256_file(archive)
    (output / f"{archive.name}.sha256").write_text(f"{digest}  {archive.name}\n")
    for name in plan["assets"]:
        if not (output / name).is_file():
            raise mac.ReleaseError(f"Missing release asset: {name}")
    appcast = output / "appcast.xml"
    shutil.copyfile(ROOT / "appcast.xml", appcast)
    mac.generate_updated_appcast(
        zip_path=archive, channel=args.channel, tag=tag, repo=mac.DEFAULT_REPO, appcast_path=appcast,
        generate_appcast_bin=generator, sparkle_account=mac.DEFAULT_SPARKLE_ACCOUNT,
        ed_key_file=key_path, release_notes=release_notes,
    )
    (output / mac.cask_filename(args.channel)).write_text(mac.render_cask(
        channel=args.channel, version=args.version, build=args.build, sha256=digest,
    ))
    verify_drafts(args, plan, tag, output)


def verify_drafts(args, plan, tag, output):
    zip_name, checksum, blockmap, metadata = plan["assets"]
    archive = output / zip_name
    digest = mac.verify_checksum_file(archive, output / checksum)
    with zipfile.ZipFile(archive) as bundle:
        info = plistlib.loads(bundle.read("Botto.app/Contents/Info.plist"))
    if (info.get("CFBundleIdentifier"), info.get("CFBundleVersion"), info.get("CFBundleShortVersionString"),
            info.get("BottoUpdateChannel")) != (BUNDLE_ID, args.build, args.version, args.channel):
        raise mac.ReleaseError("Release ZIP has the wrong app identity, build, version or channel")
    if info.get("LSMinimumSystemVersion") != "15.0":
        raise mac.ReleaseError("Release ZIP must declare macOS 15.0 as its minimum version")
    rehearsal = args.ad_hoc or args.verify_rehearsal
    bundle_key = info.get("SUPublicEDKey")
    launch_env = info.get("LSEnvironment", {})
    if rehearsal:
        if not bundle_key or bundle_key == SHIPPED_SPARKLE_KEY or launch_env.get("BOTTO_DESKTOP_SERVICE") != "fake":
            raise mac.ReleaseError("Expected a rehearsal bundle with its own Sparkle key and fake service")
    # Electron's template disables the nano allocator in the release bundle.
    elif launch_env and launch_env != {"MallocNanoZone": "0"}:
        raise mac.ReleaseError("Rehearsal bundle cannot pass publication verification")
    elif bundle_key != SHIPPED_SPARKLE_KEY:
        raise mac.ReleaseError("Release ZIP must use the shipped Sparkle public key")

    appcast = output / "appcast.xml"
    mac.verify_appcast_xml(appcast, expected_zip_name=zip_name, expected_channel=args.channel)
    url = f"https://github.com/{mac.DEFAULT_REPO}/releases/download/{tag}/{zip_name}"
    draft = ET.parse(appcast)
    item = draft.find(f"./channel/item/enclosure[@url='{url}']/..")
    if item is None or (item.findtext(SPARKLE + "version"), item.findtext(SPARKLE + "shortVersionString"),
                        item.findtext(SPARKLE + "minimumSystemVersion"),
                        item.findtext(SPARKLE + "hardwareRequirements")) != (args.build, args.version, "15.0", "arm64"):
        raise mac.ReleaseError("Sparkle entry has the wrong URL, build, version, macOS minimum or architecture")
    enclosure = item.find("enclosure")
    if enclosure.get("length") != str(archive.stat().st_size):
        raise mac.ReleaseError("Sparkle enclosure length differs from the release ZIP")
    published = ET.parse(ROOT / "appcast.xml")
    for old in published.findall("./channel/item/enclosure"):
        retained = draft.find(f"./channel/item/enclosure[@url='{old.get('url')}']")
        if retained is not None and retained.attrib != old.attrib:
            raise mac.ReleaseError("Sparkle draft changed a published enclosure")

    cask = output / mac.cask_filename(args.channel)
    if cask.read_text() != mac.render_cask(channel=args.channel, version=args.version, build=args.build, sha256=digest):
        raise mac.ReleaseError("Homebrew cask differs from the rendered cask for this release ZIP")
    mac.run_cmd(["/usr/bin/ruby", "-c", str(cask)], capture=True)
    if not (output / blockmap).stat().st_size:
        raise mac.ReleaseError("Empty Electron update blockmap")
    # The release also needs to be consumable by Electron's updater after Sparkle is gone.
    mac.run_cmd(["node", str(DESKTOP / "scripts/verify-release-metadata.mjs"), str(archive), str(output / metadata),
                 tag[1:], bundle_key, enclosure.get(SPARKLE + "edSignature")])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="print the publication plan without writing files")
    mode.add_argument("--package", action="store_true", help="sign, notarize and stage assets locally")
    mode.add_argument("--ad-hoc", action="store_true", help="stage local rehearsal assets with disposable signing")
    parser.add_argument("--channel", choices=("stable", "beta"), default="beta")
    parser.add_argument("--version")
    parser.add_argument("--build")
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--verify-dir", type=Path, help="with --dry-run, verify drafts already staged in this directory")
    parser.add_argument("--verify-rehearsal", action="store_true", help="verify ad-hoc artifacts instead of publication drafts")
    parser.add_argument("--release-notes-file", type=Path, help="embed plain-text release notes in the staged appcast")
    args = parser.parse_args()
    if args.verify_dir and not args.dry_run:
        parser.error("--verify-dir requires --dry-run")
    if args.verify_rehearsal and not args.verify_dir:
        parser.error("--verify-rehearsal requires --verify-dir")
    if args.release_notes_file and args.dry_run:
        parser.error("--release-notes-file requires --package or --ad-hoc")
    package_version = json.loads((DESKTOP / "package.json").read_text())["version"]
    version, _, beta_build = package_version.partition("-beta.")
    args.version = args.version or version
    args.build = mac.validate_build(args.build or beta_build)
    plan = release_plan(args.channel, args.version, args.build)
    if args.ad_hoc or args.verify_rehearsal:
        plan["rehearsalOnly"] = True
    if args.package or args.ad_hoc:
        package(args, plan)
    if args.verify_dir:
        verify_drafts(args, plan, mac.release_tag(args.version, args.channel, args.build), args.verify_dir.resolve())
    print(json.dumps(plan, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (mac.ReleaseError, OSError, zipfile.BadZipFile, ET.ParseError) as error:
        sys.exit(str(error))
