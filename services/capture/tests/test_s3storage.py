"""S3 storage adapter against moto's in-process S3 (no network, no real credentials)."""

import io
import os
from dataclasses import replace
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import boto3
import pytest
from moto import mock_aws

from capture.app import build_storage
from capture.config import Settings
from capture.s3storage import MAX_PRESIGN_S, S3Storage
from capture.storage import PACKAGES, RAW, StorageError

RAW_BUCKET, PKG_BUCKET = "statueto-raw-test", "statueto-packages-test"
REGION = "eu-central-1"


@pytest.fixture
def s3(monkeypatch):
    for name, value in {"AWS_ACCESS_KEY_ID": "testing", "AWS_SECRET_ACCESS_KEY": "testing",
                        "AWS_DEFAULT_REGION": REGION}.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    with mock_aws():
        client = boto3.client("s3", region_name=REGION)
        for bucket in (RAW_BUCKET, PKG_BUCKET):
            client.create_bucket(
                Bucket=bucket, CreateBucketConfiguration={"LocationConstraint": REGION}
            )
        yield client


@pytest.fixture
def storage(s3):
    return S3Storage({RAW: RAW_BUCKET, PACKAGES: PKG_BUCKET}, region=REGION)


def keys(client, bucket):
    return sorted(o["Key"] for o in client.list_objects_v2(Bucket=bucket).get("Contents", []))


def test_round_trip_and_uri_shape(storage, s3):
    uri = storage.put(PACKAGES, "ast_X/refs/abc.png", b"png")
    assert uri == "s3://identity-packages/ast_X/refs/abc.png"
    assert storage.get(uri) == b"png"
    storage.delete(uri)
    with pytest.raises(KeyError):
        storage.get(uri)


def test_buckets_are_isolated(storage, s3):
    storage.put(RAW, "cap_1/selected/f.png", b"raw")
    storage.put(PACKAGES, "ast_1/refs/r.png", b"ref")
    assert keys(s3, RAW_BUCKET) == ["cap_1/selected/f.png"]
    assert keys(s3, PKG_BUCKET) == ["ast_1/refs/r.png"]
    with pytest.raises(ValueError, match="own bucket"):
        S3Storage({RAW: "same", PACKAGES: "same"})
    with pytest.raises(ValueError):
        S3Storage({RAW: RAW_BUCKET})


def test_server_side_encryption_is_set(storage, s3):
    storage.put(RAW, "cap_1/a.png", b"a")
    storage.put_stream(RAW, "cap_1/b.webm", io.BytesIO(b"b" * 10), max_bytes=100)
    for key in ("cap_1/a.png", "cap_1/b.webm"):
        assert s3.head_object(Bucket=RAW_BUCKET, Key=key)["ServerSideEncryption"] == "AES256"


def test_kms_encryption_when_a_key_is_configured(s3):
    key_id = boto3.client("kms", region_name=REGION).create_key()["KeyMetadata"]["KeyId"]
    st = S3Storage({RAW: RAW_BUCKET, PACKAGES: PKG_BUCKET}, region=REGION, kms_key_id=key_id)
    st.put(RAW, "cap_1/a.png", b"a")
    head = s3.head_object(Bucket=RAW_BUCKET, Key="cap_1/a.png")
    assert head["ServerSideEncryption"] == "aws:kms" and key_id in head["SSEKMSKeyId"]


def test_put_stream_size_limit(storage, s3):
    with pytest.raises(StorageError, match="exceeds"):
        storage.put_stream(RAW, "cap_1/big.mp4", io.BytesIO(b"x" * 101), max_bytes=100)
    assert keys(s3, RAW_BUCKET) == []
    uri = storage.put_stream(RAW, "cap_1/ok.mp4", io.BytesIO(b"x" * 100), max_bytes=100)
    assert len(storage.get(uri)) == 100


@pytest.mark.parametrize("key", ["", "/abs", "../x", "a/../../b", "a//b", "\\\\x"])
def test_invalid_keys_rejected(storage, key):
    with pytest.raises(StorageError):
        storage.put(RAW, key, b"x")


def test_unknown_bucket_and_foreign_uri_rejected(storage):
    with pytest.raises(StorageError):
        storage.put("marketplace", "k", b"x")
    with pytest.raises(StorageError):
        storage.get("local://raw-captures/k")
    with pytest.raises(StorageError):
        storage.get("s3://identity-packages/../raw-captures/k")


def test_delete_prefix_matches_whole_segments(storage, s3):
    for key in ("cap_1/uploads/u.mp4", "cap_1/selected/f.png", "cap_1", "cap_12/selected/g.png"):
        storage.put(RAW, key, b"x")
    assert storage.delete_prefix(RAW, "cap_1") == 3
    assert keys(s3, RAW_BUCKET) == ["cap_12/selected/g.png"]
    assert storage.delete_prefix(RAW, "cap_1") == 0


def test_delete_prefix_handles_more_than_one_batch(storage, s3):
    for i in range(1003):
        s3.put_object(Bucket=RAW_BUCKET, Key=f"cap_9/selected/{i}.png", Body=b"x")
    assert storage.delete_prefix(RAW, "cap_9") == 1003
    assert keys(s3, RAW_BUCKET) == []


def test_open_local_downloads_privately_and_cleans_up(storage):
    uri = storage.put(RAW, "cap_1/uploads/clip.webm", b"video")
    with storage.open_local(uri) as path:
        assert path.read_bytes() == b"video" and path.suffix == ".webm"
        if os.name != "nt":  # POSIX mode bits; on Windows the user-profile ACL protects it
            assert (path.parent.stat().st_mode & 0o077) == 0
        seen = path
    assert not seen.exists() and not seen.parent.exists()
    with pytest.raises(KeyError), storage.open_local("s3://raw-captures/cap_1/missing.webm"):
        pass


def test_open_local_cleans_up_when_the_block_fails(storage):
    uri = storage.put(RAW, "cap_1/x.png", b"x")
    seen: list[Path] = []
    with pytest.raises(RuntimeError), storage.open_local(uri) as path:
        seen.append(path)
        raise RuntimeError("analysis failed")
    assert not seen[0].parent.exists()


def test_presign_is_short_lived(storage):
    uri = storage.put(PACKAGES, "ast_1/refs/r.png", b"ref")
    url = storage.presign_get(uri, 120)
    parsed = urlparse(url)
    assert PKG_BUCKET in url and parsed.path.endswith("/ast_1/refs/r.png")
    assert parse_qs(parsed.query)["X-Amz-Expires"] == ["120"]
    with pytest.raises(ValueError):
        storage.presign_get(uri, MAX_PRESIGN_S + 1)
    with pytest.raises(ValueError):
        storage.presign_get(uri, 0)


def test_wipe_is_refused(storage, s3):
    storage.put(RAW, "cap_1/a.png", b"a")
    with pytest.raises(StorageError):
        storage.wipe()
    assert keys(s3, RAW_BUCKET) == ["cap_1/a.png"]


def _settings(**kw) -> Settings:
    base = Settings(storage_root=Path("unused"), model_path=Path("unused"), internal_token="",
                    fictional_only=True, target_fps=8)
    return replace(base, **kw)


def test_build_storage_wiring(s3, tmp_path):
    assert type(build_storage(_settings(storage_root=tmp_path))).__name__ == "LocalStorage"
    with pytest.raises(ValueError, match="CAPTURE_DATABASE_URL"):
        build_storage(_settings(storage_kind="s3", s3_bucket_raw=RAW_BUCKET,
                                s3_bucket_packages=PKG_BUCKET))
    with pytest.raises(ValueError, match="BUCKET"):
        build_storage(_settings(storage_kind="s3", database_url="postgresql://x/y"))
    with pytest.raises(ValueError, match="local or s3"):
        build_storage(_settings(storage_kind="gcs"))
    st = build_storage(_settings(storage_kind="s3", database_url="postgresql://x/y",
                                 s3_bucket_raw=RAW_BUCKET, s3_bucket_packages=PKG_BUCKET,
                                 s3_region=REGION))
    assert isinstance(st, S3Storage)


def test_settings_read_s3_env(monkeypatch):
    monkeypatch.setenv("CAPTURE_STORAGE", "S3")
    monkeypatch.setenv("CAPTURE_S3_BUCKET_RAW", RAW_BUCKET)
    monkeypatch.setenv("CAPTURE_S3_BUCKET_PACKAGES", PKG_BUCKET)
    monkeypatch.setenv("CAPTURE_S3_ENDPOINT_URL", "http://minio:9000")
    s = Settings.from_env()
    assert (s.storage_kind, s.s3_bucket_raw, s.s3_bucket_packages, s.s3_endpoint_url) == (
        "s3", RAW_BUCKET, PKG_BUCKET, "http://minio:9000")


def test_service_pipeline_on_s3(storage, s3, tmp_path):
    from test_service import ALL, Clock, write_video

    from capture.service import CaptureService
    from capture.verify import FictionalOnlyVerifier
    from conftest import scripted_factory

    clip = tmp_path / "clip.avi"
    write_video(clip, n_frames=40)
    svc = CaptureService(analyzer_factory=scripted_factory(ALL), storage=storage,
                         verifier=FictionalOnlyVerifier(), clock=Clock())
    s = svc.create_session("fictional", "guided_video")
    assert svc.analyze_video_file(s.id, clip).complete
    raw = keys(s3, RAW_BUCKET)
    assert len(raw) == 5 and not any("/uploads/" in k for k in raw)  # clip deleted
    pkg = svc.build_package(s.id)
    assert all(r["uri"].startswith("s3://identity-packages/") for r in pkg["references"])
    assert svc.reference_png(s.asset_id, 1, "front")[:8] == b"\x89PNG\r\n\x1a\n"
    svc.erase_asset(s.asset_id, "test")
    assert keys(s3, RAW_BUCKET) == [] and keys(s3, PKG_BUCKET) == []
