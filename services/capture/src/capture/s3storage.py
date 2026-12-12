"""S3-compatible object storage (architecture.md §5, §9; ADR-0004, ADR capture-0006).

Each logical data-class bucket (`raw-captures` C3, `identity-packages` C2) maps to its own
real bucket, so access to C3 can be granted to the capture role alone. Every object is
written with server-side encryption. Credentials come only from the standard AWS chain
(environment, shared config, instance or task role); nothing here reads or logs them.
"""

import shutil
import tempfile
from collections.abc import Iterator, Mapping
from contextlib import AbstractContextManager, contextmanager
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Any, BinaryIO

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from capture.storage import BUCKETS, StorageError, check_key

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client

SCHEME = "s3://"
MAX_PRESIGN_S = 15 * 60  # C2 delivery links stay short-lived (I-6)
_SPOOL_BYTES = 8 * 1024 * 1024
_NOT_FOUND = frozenset({"NoSuchKey", "404", "NotFound"})


class S3Storage:
    def __init__(
        self,
        buckets: Mapping[str, str],
        *,
        endpoint_url: str | None = None,
        region: str | None = None,
        kms_key_id: str | None = None,
        client: "S3Client | None" = None,
    ) -> None:
        if set(buckets) != BUCKETS:
            raise ValueError(f"configure exactly these buckets: {sorted(BUCKETS)}")
        names = [buckets[b] for b in sorted(BUCKETS)]
        if any(not n for n in names):
            raise ValueError("every data-class bucket needs a name")
        if len(set(names)) != len(names):
            raise ValueError("each data class needs its own bucket (ADR-0004)")
        self._buckets = dict(buckets)
        self._client: S3Client = client or boto3.client(
            "s3", endpoint_url=endpoint_url, region_name=region,
            config=Config(signature_version="s3v4", retries={"mode": "standard"}),
        )
        self._sse: dict[str, Any] = (
            {"ServerSideEncryption": "aws:kms", "SSEKMSKeyId": kms_key_id}
            if kms_key_id else {"ServerSideEncryption": "AES256"}
        )

    # ---- addressing ---------------------------------------------------------------------

    def _target(self, bucket: str, key: str) -> tuple[str, str]:
        check_key(bucket, key)
        return self._buckets[bucket], key.replace("\\", "/")

    def _parse(self, uri: str) -> tuple[str, str]:
        if not uri.startswith(SCHEME):
            raise StorageError("not an s3 storage uri")
        bucket, _, key = uri[len(SCHEME):].partition("/")
        return self._target(bucket, key)

    @staticmethod
    def _uri(bucket: str, key: str) -> str:
        return f"{SCHEME}{bucket}/{key.replace(chr(92), '/')}"

    # ---- Storage protocol ---------------------------------------------------------------

    def put(self, bucket: str, key: str, data: bytes) -> str:
        real, k = self._target(bucket, key)
        self._client.put_object(Bucket=real, Key=k, Body=data, **self._sse)
        return self._uri(bucket, k)

    def put_stream(self, bucket: str, key: str, stream: BinaryIO, max_bytes: int) -> str:
        real, k = self._target(bucket, key)
        with tempfile.SpooledTemporaryFile(max_size=_SPOOL_BYTES) as spool:
            written = 0
            while chunk := stream.read(1 << 20):
                written += len(chunk)
                if written > max_bytes:
                    raise StorageError(f"upload exceeds {max_bytes} bytes")
                spool.write(chunk)
            spool.seek(0)
            self._client.upload_fileobj(spool, real, k, ExtraArgs=dict(self._sse))
        return self._uri(bucket, k)

    def get(self, uri: str) -> bytes:
        real, k = self._parse(uri)
        try:
            return self._client.get_object(Bucket=real, Key=k)["Body"].read()
        except ClientError as e:
            if _code(e) in _NOT_FOUND:
                raise KeyError(uri) from e
            raise

    @contextmanager
    def _open_local(self, uri: str) -> Iterator[Path]:
        real, k = self._parse(uri)
        tmpdir = Path(tempfile.mkdtemp(prefix="capture-"))  # mode 0700: private to this user
        path = tmpdir / f"object{PurePosixPath(k).suffix}"  # keep the suffix for decoders
        try:
            try:
                self._client.download_file(real, k, str(path))
            except ClientError as e:
                if _code(e) in _NOT_FOUND:
                    raise KeyError(uri) from e
                raise
            yield path
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)

    def open_local(self, uri: str) -> AbstractContextManager[Path]:
        return self._open_local(uri)

    def delete(self, uri: str) -> None:
        real, k = self._parse(uri)
        self._client.delete_object(Bucket=real, Key=k)

    def delete_prefix(self, bucket: str, prefix: str) -> int:
        """Delete the object named `prefix` and everything under `prefix/`."""
        real, p = self._target(bucket, prefix)
        p = p.rstrip("/")
        keys: list[str] = []
        paginator = self._client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=real, Prefix=p):
            keys.extend(
                o["Key"] for o in page.get("Contents", [])
                if o["Key"] == p or o["Key"].startswith(p + "/")
            )
        for i in range(0, len(keys), 1000):
            batch: Any = {"Objects": [{"Key": key} for key in keys[i:i + 1000]], "Quiet": True}
            out = self._client.delete_objects(Bucket=real, Delete=batch)
            if out.get("Errors"):
                raise StorageError(f"could not delete {len(out['Errors'])} object(s)")
        return len(keys)

    def wipe(self) -> int:
        """Refused: S3 holds persistent data that the database still references."""
        raise StorageError("refusing to wipe S3 storage; erase assets through the service")

    # ---- delivery -----------------------------------------------------------------------

    def presign_get(self, uri: str, expires_s: int = 300) -> str:
        """A short-lived download URL for one object (C2 delivery for an allowed draft)."""
        if not 0 < expires_s <= MAX_PRESIGN_S:
            raise ValueError(f"expires_s must be between 1 and {MAX_PRESIGN_S}")
        real, k = self._parse(uri)
        return self._client.generate_presigned_url(
            "get_object", Params={"Bucket": real, "Key": k}, ExpiresIn=expires_s
        )


def _code(e: ClientError) -> str:
    return str(e.response.get("Error", {}).get("Code", ""))
