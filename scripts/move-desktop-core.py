#!/usr/bin/env python3
"""Replay the Desktop extraction on a clean, pre-workspace checkout of main.

Save the migration ref before switching to the new base, then run:

    git show <migration-ref>:scripts/move-desktop-core.py > /tmp/move-core.py
    python3 /tmp/move-core.py --replay <migration-ref>

The codemod moves the latest Desktop files and updates their imports. Git then
three-way applies the workspace integration and platform edits. Inspect the
staged result and resolve any overlapping changes before running the gates.
"""
import argparse
import os
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess
import tempfile

DESKTOP = PurePosixPath("Desktop/src")
CORE = PurePosixPath("packages/core/src")
SCRIPT = "scripts/move-desktop-core.py"
# Names include colocated tests and assets. Whole folders follow their owner.
MODULES = {
    "contract": ("contract", {"model", "service", "pinOrder", "snapshot", "oneOffModelCall"}),
    "t3": ("core", {"wire"}),
    "domain": ("core", {"projection", "shelf", "spaceIcon", "spaceIconStyle", "look", "avatarCatalog", "manifest", "requests", "identity"}),
    "presentation": ("core", {"proseAutosaver"}),
    "fake": ("fake", None),
    "tokens": ("ui/tokens", None),
}
IMPORT = re.compile(r"""(\bfrom\s+|\bimport\s*\(?\s*)(["'])(\.[^"'\n]+)\2""")


def git(*args, **kwargs):
    return subprocess.check_output(["git", *args], **kwargs)


def destination(path):
    name = path.name.split(".")[0]
    for entry, (folder, names) in MODULES.items():
        if path.parent == DESKTOP / folder and (names is None or name in names):
            return CORE / entry / path.name, entry
    if path.is_relative_to("Desktop/vendor"):
        return PurePosixPath("packages/core/vendor") / path.relative_to("Desktop/vendor"), None
    if path.is_relative_to(DESKTOP / "ui/fonts"):
        return CORE / "fonts" / path.name, None
    if path.name in {"sharedFixtures.test.ts", "vendor.test.ts", "pairingFixtures.test.ts"}:
        return PurePosixPath("packages/core/test") / path.name, None
    if path.parent == DESKTOP / "renderer/src/replies" and name in {"fileKinds", "references"}:
        return CORE / "presentation" / path.name, "presentation"
    return path, None


def rewrite(source, path, dest, targets):
    def specifier(match):
        prefix, quote, spec = match.group(1, 2, 3)
        target = PurePosixPath(posixpath.normpath(path.parent / spec))
        moved, entry = targets.get(target, (target, None))
        if target == moved and path == dest:
            return match[0]
        if entry and path == dest and target.suffix == ".ts":
            spec = "@botto/core/" + entry
        else:
            spec = posixpath.relpath(moved, dest.parent)
            if not spec.startswith("."):
                spec = "./" + spec
        return prefix + quote + spec + quote
    return IMPORT.sub(specifier, source)


def mechanical_tree(base):
    """Transform tracked blobs in a private index, preserving modes and other paths."""
    files = {}
    for row in git("ls-tree", "-rz", base, "--", "Desktop").decode().split("\0"):
        if row:
            metadata, path = row.split("\t", 1)
            mode, _, blob = metadata.split()
            files[PurePosixPath(path)] = (mode, blob)
    targets = {path: destination(path) for path in files}
    edits = []
    for path, (mode, blob) in files.items():
        dest, _ = targets[path]
        new_blob = blob
        if path.suffix in {".ts", ".tsx", ".mjs"} and not path.is_relative_to("Desktop/vendor"):
            source = git("cat-file", "blob", blob).decode()
            result = rewrite(source, path, dest, targets)
            if result != source:
                new_blob = git("hash-object", "-w", "--stdin", input=result.encode()).decode().strip()
        if path != dest:
            edits.append(f"0 {'0' * 40}\t{path}\0")
        if path != dest or blob != new_blob:
            edits.append(f"{mode} {new_blob}\t{dest}\0")
    with tempfile.TemporaryDirectory(prefix="botto-core-index-") as scratch:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(scratch) / "index")}
        git("read-tree", base, env=env)
        git("update-index", "-z", "--index-info", env=env, input="".join(edits).encode())
        # Treat the replay tool as an addition even if it preceded the moves on
        # the original branch. This also works against a squash-merged reference.
        git("update-index", "--force-remove", "--", SCRIPT, env=env)
        return git("write-tree", env=env, text=True).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replay", metavar="MIGRATION_REF", required=True)
    args = parser.parse_args()
    os.chdir(git("rev-parse", "--show-toplevel", text=True).strip())
    if git("ls-files", "--unmerged"):
        raise SystemExit("Resolve the outstanding merge conflicts before replaying.")
    if not Path(DESKTOP / "contract/model.ts").exists() and Path("packages/core/package.json").exists():
        print("Desktop already uses the core workspace.")
        return
    if git("status", "--porcelain") or git("ls-files", "--", "packages/core"):
        raise SystemExit("Start from a clean checkout of main before the core extraction.")
    ref = git("rev-parse", "--verify", "--end-of-options", args.replay + "^{commit}", text=True).strip()
    removal = git("log", "--first-parent", "--diff-filter=D", "-1", "--format=%H", ref,
                  "--", "Desktop/src/contract/model.ts", text=True).strip()
    if not removal:
        raise SystemExit("The supplied reference does not contain the core extraction.")
    original = mechanical_tree(removal + "^")
    current = mechanical_tree("HEAD")
    moves = git("diff", "--binary", "HEAD", current)
    integration = git("diff", "--binary", original, ref)
    if moves:
        subprocess.run(["git", "apply", "--index", "-"], input=moves, check=True)
    if integration:
        applied = subprocess.run(["git", "apply", "--3way", "--index", "-"], input=integration)
        if applied.returncode:
            if git("ls-files", "--unmerged"):
                raise SystemExit("Resolve the listed conflicts and stage the result before running the gates.")
            # An inapplicable patch (e.g. an upstream deletion) made no changes.
            # Reverse just our moves, leaving the original checkout ready to retry.
            if moves:
                subprocess.run(["git", "apply", "--reverse", "--index", "-"], input=moves, check=True)
            raise SystemExit("Workspace integration failed. Restored the pre-migration checkout; see Git's errors above.")


if __name__ == "__main__":
    main()
