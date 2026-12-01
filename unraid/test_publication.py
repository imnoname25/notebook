import base64
import io
import json
from pathlib import Path
import unittest
from unittest.mock import patch
import zipfile

import approval
from deploy_core import IMAGE, REPOSITORY, StopError, hash_bytes


SHA = "a" * 40
OTHER = "b" * 40
RUN = 123
ATTEMPT = 2
TAG = "refs/tags/v0.6.1"
WORKFLOW_BYTES = (Path(__file__).resolve().parents[1] / approval.DOCKER_WORKFLOW).read_bytes()
SUCCESS = {"status": "completed", "conclusion": "success"}


class PublicationTest(unittest.TestCase):
    def setUp(self):
        self.client = approval.GitHub()
        self.run = {
            **SUCCESS, "id": RUN, "run_attempt": ATTEMPT, "head_sha": SHA,
            "event": "workflow_dispatch", "workflow_id": 88,
            "repository": {"full_name": REPOSITORY}, "path": approval.DOCKER_WORKFLOW,
        }
        self.jobs = [
            {**SUCCESS, "name": name, "run_id": RUN, "head_sha": SHA, "run_attempt": ATTEMPT,
             "started_at": "2026-01-01T00:00:00Z", "completed_at": "2026-01-01T00:10:00Z"}
            for name in ("validate", "smoke", "publish")
        ]
        self.jobs[-1]["steps"] = [{**SUCCESS, "name": name} for name in approval.PUBLICATION_STEPS]
        self.value = {
            "format": 1, "repository": REPOSITORY, "sha": SHA, "ref": TAG, "version": "0.6.1",
            "migrations": [{"name": "migration", "sha256": "e" * 64}],
            "image": IMAGE + "c" * 64, "workflow": approval.DOCKER_WORKFLOW,
            "run_id": RUN, "run_attempt": ATTEMPT, "event": "workflow_dispatch",
            "promote_production": True, "platforms": approval.PLATFORMS,
        }
        self.tag = {"ref": TAG, "object": {"type": "tag", "sha": "d" * 40}}
        self.annotated = {"sha": "d" * 40, "tag": "v0.6.1", "object": {"type": "commit", "sha": SHA}}
        self.source = WORKFLOW_BYTES
        self.artifact_owner = {"id": RUN, "head_sha": SHA}
        self.artifact_created = "2026-01-01T00:08:00Z"
        self.artifact_available = True
        self.corrupt_artifact = False

    def verify(self):
        raw = json.dumps(self.value).encode()
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as archive:
            archive.writestr("image.json", raw)
        zipped = buf.getvalue()
        artifact = {
            "id": 555, "name": f"notebook-image-{SHA}-attempt-{ATTEMPT}", "expired": False,
            "workflow_run": self.artifact_owner, "created_at": self.artifact_created,
            "size_in_bytes": len(zipped), "digest": "sha256:" + hash_bytes(zipped),
        }
        responses = {
            f"/actions/runs/{RUN}": self.run,
            "/actions/workflows/docker-publish.yml": {"id": 88, "path": approval.DOCKER_WORKFLOW},
            "/contents/" + approval.DOCKER_WORKFLOW + "?ref=" + SHA: {
                "encoding": "base64", "content": base64.b64encode(self.source).decode(),
            },
            f"/actions/runs/{RUN}/attempts/{ATTEMPT}/jobs?per_page=100": {
                "total_count": len(self.jobs), "jobs": self.jobs,
            },
            f"/actions/runs/{RUN}/artifacts?per_page=100": {
                "total_count": int(self.artifact_available),
                "artifacts": [artifact] if self.artifact_available else [],
            },
            "/git/ref/tags/v0.6.1": self.tag,
            "/git/tags/" + "d" * 40: self.annotated,
        }
        with patch.object(self.client, "api", side_effect=responses.__getitem__), patch.object(
            self.client, "request", return_value=io.BytesIO(zipped + b"x" if self.corrupt_artifact else zipped)
        ), patch("approval.verify_registry") as registry:
            result = approval.build_manifest(self.client, str(RUN))
            registry.assert_called_once_with(self.value)
            self.assertEqual(result, (self.value, raw))

    def test_reviewed_workflow_hash_matches_checkout(self):
        self.assertEqual(hash_bytes(WORKFLOW_BYTES), approval.TRUSTED_DOCKER_WORKFLOW_SHA256)

    def test_successful_manual_stable_publication(self):
        self.verify()

    def test_event_and_completed_run_required(self):
        for fields, reason in [
            ({"event": "push"}, "manual-publication-required"),
            ({"conclusion": "failure"}, "workflow-not-successful"),
            ({"workflow_id": 99}, "wrong-publication-workflow"),
            ({"repository": {"full_name": "other/notebook"}}, "wrong-workflow"),
        ]:
            with self.subTest(fields=fields):
                with patch.dict(self.run, fields):
                    with self.assertRaisesRegex(StopError, reason):
                        self.verify()

    def test_manifest_values_are_bound_to_the_attempt(self):
        for fields, reason in [
            ({"ref": "refs/heads/main"}, "stable-release-required"),
            ({"promote_production": False}, "publication-manifest-identity-mismatch"),
            ({"sha": OTHER}, "build-sha-mismatch"),
            ({"run_attempt": ATTEMPT - 1}, "publication-manifest-identity-mismatch"),
            ({"run_id": RUN + 1}, "publication-manifest-identity-mismatch"),
            ({"version": "0.6.2"}, "stable-release-required"),
        ]:
            with self.subTest(fields=fields), patch.dict(self.value, fields):
                with self.assertRaisesRegex(StopError, reason):
                    self.verify()

    def test_moved_tag_and_unreviewed_workflow(self):
        self.annotated["object"]["sha"] = OTHER
        with self.assertRaisesRegex(StopError, "release-tag-sha-mismatch"):
            self.verify()
        self.source += b"\n"
        with self.assertRaisesRegex(StopError, "publication-workflow-not-reviewed"):
            self.verify()

    def test_publish_and_gate_must_pass_in_this_attempt(self):
        publish = self.jobs[-1]
        for fields in ({"conclusion": "failure"}, {"conclusion": "skipped"}, {"run_attempt": 1}):
            with self.subTest(fields=fields), patch.dict(publish, fields):
                with self.assertRaisesRegex(StopError, "publication-job-not-successful"):
                    self.verify()
        with patch.dict(publish["steps"][0], {"conclusion": "failure"}):
            with self.assertRaisesRegex(StopError, "publication-step-not-successful"):
                self.verify()
        self.jobs.pop(0)
        with self.assertRaisesRegex(StopError, "missing-or-ambiguous-publication-job"):
            self.verify()

    def test_artifact_origin_window_and_zip_integrity(self):
        self.corrupt_artifact = True
        with self.assertRaisesRegex(StopError, "artifact-digest-mismatch"):
            self.verify()
        self.artifact_owner["id"] = RUN + 1
        with self.assertRaisesRegex(StopError, "wrong-publication-artifact-run"):
            self.verify()
        self.artifact_owner["id"] = RUN
        self.artifact_created = "2026-01-01T00:11:00Z"
        with self.assertRaisesRegex(StopError, "publication-artifact-outside-attempt"):
            self.verify()
        self.artifact_available = False
        with self.assertRaisesRegex(StopError, "missing-or-ambiguous-artifact"):
            self.verify()


class RegistryTest(unittest.TestCase):
    def verify(self, revision=SHA, tampered=False, include_amd64=True):
        def encoded(value):
            blob = json.dumps(value).encode()
            return "sha256:" + hash_bytes(blob), blob

        config, config_bytes = encoded({
            "architecture": "amd64", "os": "linux",
            "config": {"Labels": {"org.opencontainers.image.revision": revision}},
        })
        child, child_bytes = encoded({"config": {"digest": config}})
        platforms = [{"platform": {"os": "linux", "architecture": "arm64"}, "digest": child}]
        if include_amd64:
            platforms.append({"platform": {"os": "linux", "architecture": "amd64"}, "digest": child})
        index, index_bytes = encoded({"manifests": platforms})
        repo = "/v2/" + REPOSITORY
        responses = {
            repo + "/manifests/v0.6.1": index_bytes + b"x" if tampered else index_bytes,
            repo + "/manifests/" + child: child_bytes,
            repo + "/blobs/" + config: config_bytes,
        }

        def request(path, *args, **kwargs):
            if path.startswith("/token?"):
                return b'{"token":"test-only"}'
            return responses[path]

        with patch("approval.registry_bytes", side_effect=request):
            approval.verify_registry({"image": IMAGE + index.removeprefix("sha256:"), "ref": TAG, "sha": SHA})

    def test_exact_registry_content(self):
        self.verify()

    def test_invalid_registry_evidence(self):
        for options, reason in [
            ({"tampered": True}, "registry-digest-mismatch"),
            ({"revision": OTHER}, "registry-oci-revision-mismatch"),
            ({"include_amd64": False}, "missing-registry-platform"),
        ]:
            with self.subTest(options=options), self.assertRaisesRegex(StopError, reason):
                self.verify(**options)
