"""HTTPS-only GitHub approval metadata. Never connects to Unraid or accepts arbitrary URLs."""
import base64
import datetime as dt
import io
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

from deploy_core import REPOSITORY, checksum, digest, hash_bytes, manifest, require

MAX_BYTES = 1024 * 1024
DOCKER_WORKFLOW = ".github/workflows/docker-publish.yml"
TRUSTED_DOCKER_WORKFLOW_SHA256 = "7dd598a9c040ee81e305d2cdb6886c02af1cae9d11104734bf81f2c7fbdffe6c"
PUBLICATION_STEPS = (
    "Confirm stable production publication",
    "Verify published registry digest, tags and platforms",
    "Upload stable publication manifest",
)
PLATFORMS = ["linux/amd64", "linux/arm64"]
REGISTRY_TYPES = ", ".join((
    "application/vnd.oci.image.index.v1+json",
    "application/vnd.docker.distribution.manifest.list.v2+json",
    "application/vnd.oci.image.manifest.v1+json",
    "application/vnd.docker.distribution.manifest.v2+json",
))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class GitHub:
    def __init__(self, token=None):
        self.token = token

    def request(self, path):
        headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": "notebook-unraid-approval"}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        request = urllib.request.Request("https://api.github.com/repos/" + REPOSITORY + path, headers=headers)
        return urllib.request.build_opener(NoRedirect()).open(request, timeout=30)

    def api(self, path):
        with self.request(path) as response:
            raw = response.read(MAX_BYTES + 1)
        require(len(raw) <= MAX_BYTES, "github-response-too-large")
        return json.loads(raw)

    def artifact(self, run_id, name, filename, publication_job=None):
        require(re.fullmatch("[1-9][0-9]*", str(run_id)), "invalid-run-id")
        artifacts = self.api(f"/actions/runs/{run_id}/artifacts?per_page=100")
        if publication_job is not None:
            require(artifacts.get("total_count") == len(artifacts["artifacts"]), "incomplete-publication-artifacts")
        matches = [a for a in artifacts["artifacts"] if a["name"] == name and not a["expired"]]
        require(len(matches) == 1, "missing-or-ambiguous-artifact")
        entry = matches[0]
        if publication_job is not None:
            owner = entry.get("workflow_run") or {}
            require(owner.get("id") == int(run_id) and owner.get("head_sha") == publication_job["head_sha"], "wrong-publication-artifact-run")
            created = dt.datetime.fromisoformat(entry["created_at"])
            started = dt.datetime.fromisoformat(publication_job["started_at"])
            ended = dt.datetime.fromisoformat(publication_job["completed_at"])
            require(started <= created <= ended, "publication-artifact-outside-attempt")
        require(entry["size_in_bytes"] <= MAX_BYTES, "artifact-too-large")
        checksum(entry.get("digest", "").removeprefix("sha256:"))
        try:
            with self.request(f"/actions/artifacts/{int(entry['id'])}/zip") as response:
                raw = response.read(MAX_BYTES + 1)
        except urllib.error.HTTPError as error:
            require(error.code == 302, "artifact-download-failed")
            location = error.headers.get("Location", "")
            target = urllib.parse.urlsplit(location)
            require(target.scheme == "https" and target.hostname and target.hostname.endswith((".blob.core.windows.net", ".actions.githubusercontent.com")), "artifact-redirect-denied")
            # Signed blob URL only, without the GitHub Authorization header. Deny further redirects.
            with urllib.request.build_opener(NoRedirect()).open(location, timeout=60) as response:
                raw = response.read(MAX_BYTES + 1)
        require(len(raw) <= MAX_BYTES and "sha256:" + hash_bytes(raw) == entry["digest"], "artifact-digest-mismatch")
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            require(archive.namelist() == [filename], "unexpected-artifact-entries")
            require(archive.getinfo(filename).file_size <= MAX_BYTES, "artifact-entry-too-large")
            return archive.read(filename)

    def run(self, run_id, workflow, branch=None, delivering=False):
        require(re.fullmatch("[1-9][0-9]*", str(run_id)), "invalid-run-id")
        run = self.api(f"/actions/runs/{run_id}")
        require(run["repository"]["full_name"] == REPOSITORY and run["path"] == ".github/workflows/" + workflow, "wrong-workflow")
        if delivering:
            require(run["status"] in ("in_progress", "completed") and run.get("conclusion") in (None, "success"), "workflow-not-deliverable")
            jobs = self.api(f"/actions/runs/{run_id}/attempts/{run['run_attempt']}/jobs?per_page=100")["jobs"]
            require(any(job["name"] == "approve" and job["conclusion"] == "success" for job in jobs), "approval-job-not-successful")
        else:
            require(run["status"] == "completed" and run["conclusion"] == "success", "workflow-not-successful")
        if branch:
            require(run["head_branch"] == branch, "wrong-workflow-branch")
        return run

    def protection(self):
        environment = self.api("/environments/production")
        rules = environment.get("protection_rules", [])
        reviewers = [person["reviewer"]["id"] for rule in rules if rule.get("type") == "required_reviewers" for person in rule.get("reviewers", []) if person.get("type") == "User"]
        require(reviewers, "required-individual-reviewers-required")
        return environment["id"], reviewers

    def manual_approval(self, run_id):
        environment_id, reviewers = self.protection()
        history = self.api(f"/actions/runs/{int(run_id)}/approvals")
        require(any(row.get("state") == "approved" and row.get("user", {}).get("id") in reviewers and any(env.get("id") == environment_id for env in row.get("environments", [])) for row in history), "recorded-environment-review-required")


def registry_bytes(path, headers=None, allow_blob_redirect=False):
    opener = urllib.request.build_opener(NoRedirect())
    request = urllib.request.Request("https://ghcr.io" + path, headers=headers or {})
    try:
        response = opener.open(request, timeout=30)
    except urllib.error.HTTPError as error:
        require(allow_blob_redirect and error.code in (302, 307), "registry-request-failed")
        location = error.headers.get("Location", "")
        target = urllib.parse.urlsplit(location)
        require(target.scheme == "https" and target.netloc == "pkg-containers.githubusercontent.com",
                "registry-redirect-denied")
        response = opener.open(location, timeout=30)
    with response:
        raw = response.read(MAX_BYTES + 1)
    require(len(raw) <= MAX_BYTES, "registry-response-too-large")
    return raw


def verify_registry(value):
    expected = digest(value["image"]).split("@", 1)[1]
    scope = urllib.parse.urlencode({"service": "ghcr.io", "scope": f"repository:{REPOSITORY}:pull"})
    token = json.loads(registry_bytes("/token?" + scope))["token"]
    headers = {"Authorization": "Bearer " + token, "Accept": REGISTRY_TYPES}
    prefix = f"/v2/{REPOSITORY}"

    def checked_json(path, expected_digest, blob=False):
        require(isinstance(expected_digest, str) and re.fullmatch("sha256:[0-9a-f]{64}", expected_digest),
                "invalid-registry-digest")
        raw = registry_bytes(prefix + path, headers, allow_blob_redirect=blob)
        require("sha256:" + hash_bytes(raw) == expected_digest, "registry-digest-mismatch")
        return json.loads(raw)

    index = checked_json("/manifests/" + value["ref"].removeprefix("refs/tags/"), expected)
    descriptor = {}
    for item in index.get("manifests", []):
        platform = item.get("platform", {})
        name = f"{platform.get('os')}/{platform.get('architecture')}"
        if name in PLATFORMS:
            require(name not in descriptor, "ambiguous-registry-platform")
            descriptor[name] = item["digest"]
    require(set(descriptor) == set(PLATFORMS), "missing-registry-platform")
    amd64 = descriptor["linux/amd64"]
    image = checked_json("/manifests/" + amd64, amd64)
    config_digest = image["config"]["digest"]
    config = checked_json("/blobs/" + config_digest, config_digest, blob=True)
    require(config.get("os") == "linux" and config.get("architecture") == "amd64", "wrong-registry-platform")
    require(config["config"]["Labels"].get("org.opencontainers.image.revision") == value["sha"],
            "registry-oci-revision-mismatch")


def verify_release_tag(github, ref, sha):
    tag = ref.removeprefix("refs/tags/")
    result = github.api("/git/ref/tags/" + tag)
    require(result.get("ref") == ref, "wrong-release-tag")
    obj = result["object"]
    if obj["type"] == "tag":
        require(re.fullmatch("[0-9a-f]{40}", obj["sha"]), "invalid-annotated-tag")
        annotated = github.api("/git/tags/" + obj["sha"])
        require(annotated.get("sha") == obj["sha"] and annotated.get("tag") == tag, "wrong-annotated-tag")
        obj = annotated["object"]
    require(obj["type"] == "commit" and obj["sha"] == sha, "release-tag-sha-mismatch")


def build_manifest(github, run_id):
    run = github.run(run_id, "docker-publish.yml")
    sha, attempt = run["head_sha"], run["run_attempt"]
    require(run.get("event") == "workflow_dispatch", "manual-publication-required")
    require(run.get("id") == int(run_id) and type(attempt) is int and attempt > 0
            and re.fullmatch("[0-9a-f]{40}", sha), "invalid-publication-run-identity")
    definition = github.api("/actions/workflows/docker-publish.yml")
    require(definition.get("path") == DOCKER_WORKFLOW and run.get("workflow_id") == definition.get("id")
            and type(definition.get("id")) is int, "wrong-publication-workflow")
    source = github.api("/contents/" + DOCKER_WORKFLOW + "?ref=" + sha)
    require(source.get("encoding") == "base64" and
            hash_bytes(base64.b64decode(source["content"])) == TRUSTED_DOCKER_WORKFLOW_SHA256,
            "publication-workflow-not-reviewed")

    # GitHub scopes this endpoint to one attempt. Re-running only failed jobs is insufficient:
    # all three jobs must be successful in the selected attempt.
    jobs = github.api(f"/actions/runs/{run_id}/attempts/{attempt}/jobs?per_page=100")
    require(jobs.get("total_count") == len(jobs["jobs"]), "incomplete-publication-jobs")
    for name in ("validate", "smoke", "publish"):
        matches = [job for job in jobs["jobs"] if job["name"] == name]
        require(len(matches) == 1, "missing-or-ambiguous-publication-job")
        job = matches[0]
        require(job.get("run_id") == int(run_id) and job.get("head_sha") == sha
                and job.get("run_attempt") == attempt
                and job.get("status") == "completed" and job.get("conclusion") == "success",
                "publication-job-not-successful")
    for name in PUBLICATION_STEPS:
        matches = [step for step in job["steps"] if step["name"] == name]
        require(len(matches) == 1 and matches[0].get("status") == "completed"
                and matches[0].get("conclusion") == "success", "publication-step-not-successful")

    name = f"notebook-image-{sha}-attempt-{attempt}"
    raw = github.artifact(run_id, name, "image.json", publication_job=job)
    value = manifest(json.loads(raw))
    require(value["sha"] == sha, "build-sha-mismatch")
    require(value.get("workflow") == DOCKER_WORKFLOW and type(value.get("run_id")) is int
            and value["run_id"] == int(run_id) and type(value.get("run_attempt")) is int
            and value["run_attempt"] == attempt and value.get("event") == run["event"]
            and value.get("promote_production") is True and value.get("platforms") == PLATFORMS,
            "publication-manifest-identity-mismatch")
    verify_release_tag(github, value["ref"], sha)
    verify_registry(value)
    current = github.run(run_id, "docker-publish.yml")
    require(current.get("run_attempt") == attempt and current.get("head_sha") == sha,
            "publication-attempt-changed")
    return value, raw


def approved(github, run_id, delivering=False):
    run = github.run(run_id, "unraid-production-approval.yml", "main", delivering=delivering)
    require(run["event"] == "workflow_dispatch", "manual-approval-required")
    value = json.loads(github.artifact(run_id, "approved-unraid-update", "approved-request.json"))
    require(str(value.get("approval_run_id")) == str(run_id), "approval-run-mismatch")
    issued = dt.datetime.fromisoformat(value["issued_at"])
    age = dt.datetime.now(dt.timezone.utc) - issued
    require(dt.timedelta(0) <= age <= dt.timedelta(hours=24), "approval-expired")
    github.manual_approval(run_id)
    candidate, raw = build_manifest(github, value["publish_run_id"])
    require(candidate["image"] == value["image"] and hash_bytes(raw) == value["manifest_sha256"], "approval-build-mismatch")
    return value


def main():
    require(os.environ.get("GITHUB_REPOSITORY") == REPOSITORY and os.environ.get("GITHUB_REF") == "refs/heads/main", "trusted-main-required")
    github = GitHub(os.environ.get("GH_TOKEN"))
    github.protection()
    candidate, raw = build_manifest(github, os.environ["PUBLISH_RUN_ID"])
    previous = digest(os.environ["PREVIOUS_IMAGE"])
    require(previous != candidate["image"], "already-current")
    review_sha = checksum(os.environ["REVIEW_SHA256"])
    preparation = os.environ["PREPARATION_ID"]
    require(re.fullmatch("[0-9a-f]{32}", preparation), "invalid-preparation-id")
    operation = os.environ["OPERATION"]
    require(operation in ("deploy", "rollback"), "invalid-operation")
    if sys.argv[1:] == ["issue"]:
        github.manual_approval(os.environ["GITHUB_RUN_ID"])
        value = {"format": 1, "repository": REPOSITORY, "image": candidate["image"], "previous_image": previous,
                 "manifest_sha256": hash_bytes(raw), "review_sha256": review_sha,
                 "publish_run_id": os.environ["PUBLISH_RUN_ID"], "approval_run_id": os.environ["GITHUB_RUN_ID"],
                 "issued_at": dt.datetime.now(dt.timezone.utc).isoformat(), "operation": operation,
                 "preparation_id": preparation, "control_sha": os.environ["GITHUB_SHA"]}
        Path("approved-request.json").write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")
    else:
        require(sys.argv[1:] == ["validate"], "invalid-mode")
    print("Approval metadata validated; no production connection was made.")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # HTTP bodies/URLs, auth headers and exceptions can contain credentials. Do not print them.
        print("Approval validation failed; check build identity and Environment protection.", file=sys.stderr)
        sys.exit(1)
