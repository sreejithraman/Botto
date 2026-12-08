"""Restore a matching simulator app from a successful mobile-ios job on main."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile


APP_ARCHIVE = "Botto.app.tar.gz"


def github_json(endpoint, *arguments):
    return json.loads(subprocess.check_output(["gh", "api", endpoint, *arguments], timeout=15))


def latest_main_artifact(actions, repository_id, name):
    response = github_json(f"{actions}/artifacts", "--method", "GET", "-f", f"name={name}")
    if response["artifacts"]:
        runs = github_json(f"{actions}/workflows/ios.yml/runs", "--method", "GET",
                           "-f", "branch=main", "-f", "event=push", "-f", "per_page=100")
        main_pushes = {
            run["id"] for run in runs["workflow_runs"]
            if run["path"] == ".github/workflows/ios.yml" and run["event"] == "push"
            and run["head_branch"] == "main"
        }
        artifacts = sorted(response["artifacts"], key=lambda artifact: artifact["created_at"], reverse=True)
        for artifact in artifacts:
            producer = artifact.get("workflow_run") or {}
            if (artifact["expired"] or artifact["name"] != name or producer.get("id") not in main_pushes
                    or producer.get("head_branch") != "main" or producer.get("head_repository_id") != repository_id):
                continue
            jobs = github_json(f"{actions}/runs/{producer['id']}/jobs?filter=all&per_page=100")["jobs"]
            # A later rerun may have executed only the jobs that failed.
            if any(job["name"] == "mobile-ios" and job["conclusion"] == "success"
                   and job["started_at"] <= artifact["created_at"] <= job["completed_at"] for job in jobs):
                return artifact
    raise ValueError(f"No successful main mobile-ios job produced a simulator app matching {name}.")


def restore(actions, artifact, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent, prefix="download-") as temporary:
        work = Path(temporary)
        download = work / "artifact.zip"
        with download.open("wb") as output:
            subprocess.run(["gh", "api", f"{actions}/artifacts/{artifact['id']}/zip"],
                           stdout=output, check=True, timeout=120)
        with download.open("rb") as source:
            digest = f"sha256:{hashlib.file_digest(source, 'sha256').hexdigest()}"
        if digest != artifact.get("digest"):
            raise ValueError("The simulator artifact digest does not match GitHub's metadata.")

        archive = work / APP_ARCHIVE
        with ZipFile(download) as zipped, zipped.open(APP_ARCHIVE) as source, archive.open("wb") as output:
            shutil.copyfileobj(source, output)
        subprocess.run(["tar", "-xzf", str(archive), "-C", str(work)], check=True, timeout=60)
        app = work / "Botto.app"
        subprocess.run(["codesign", "--verify", "--strict", str(app)], check=True, timeout=30)
        app.rename(destination)


if __name__ == "__main__":
    native_key, app_path = sys.argv[1:]
    actions = f"repos/{os.environ['GITHUB_REPOSITORY']}/actions"
    try:
        artifact = latest_main_artifact(actions, int(os.environ["GITHUB_REPOSITORY_ID"]),
                                        f"mobile-ios-app-{native_key}")
        restore(actions, artifact, Path(app_path))
    except (subprocess.SubprocessError, BadZipFile, KeyError, OSError, ValueError) as error:
        sys.exit(f"Cannot reuse a main simulator app: {error}")
    print(f"Restored simulator artifact {artifact['id']} from main run {artifact['workflow_run']['id']}.")
