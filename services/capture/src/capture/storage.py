"""Object storage with one bucket per data class (architecture.md §9, ADR-0004).

`LocalStorage` is the dev adapter; an S3 adapter implements the same methods. URIs look
like `local://<bucket>/<key>` and never contain personal data, only opaque ids and hashes.
"""

import shutil
from pathlib import Path
from typing import BinaryIO, Protocol

RAW = "raw-captures"  # C3: only the capture service reads this
PACKAGES = "identity-packages"  # C2
BUCKETS = frozenset({RAW, PACKAGES})
SCHEME = "local://"


class StorageError(Exception):
    pass


class Storage(Protocol):
    def put(self, bucket: str, key: str, data: bytes) -> str: ...
    def put_stream(self, bucket: str, key: str, stream: BinaryIO, max_bytes: int) -> str: ...
    def get(self, uri: str) -> bytes: ...
    def local_path(self, uri: str) -> Path: ...
    def delete(self, uri: str) -> None: ...
    def delete_prefix(self, bucket: str, prefix: str) -> int: ...
    def wipe(self) -> int: ...


class LocalStorage:
    def __init__(self, root: str | Path) -> None:
        self._root = Path(root).resolve()
        for bucket in BUCKETS:
            (self._root / bucket).mkdir(parents=True, exist_ok=True)

    def _path(self, bucket: str, key: str) -> Path:
        if bucket not in BUCKETS:
            raise StorageError(f"unknown bucket {bucket!r}")
        if not key or key.startswith(("/", "\\")) or ".." in key.replace("\\", "/").split("/"):
            raise StorageError("invalid key")
        base = (self._root / bucket).resolve()
        path = (base / key).resolve()
        if not path.is_relative_to(base):
            raise StorageError("invalid key")
        return path

    def _parse(self, uri: str) -> Path:
        if not uri.startswith(SCHEME):
            raise StorageError("not a local storage uri")
        bucket, _, key = uri[len(SCHEME):].partition("/")
        return self._path(bucket, key)

    def put(self, bucket: str, key: str, data: bytes) -> str:
        path = self._path(bucket, key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(path)
        return f"{SCHEME}{bucket}/{key}"

    def put_stream(self, bucket: str, key: str, stream: BinaryIO, max_bytes: int) -> str:
        path = self._path(bucket, key)
        path.parent.mkdir(parents=True, exist_ok=True)
        written = 0
        tmp = path.with_suffix(path.suffix + ".tmp")
        with tmp.open("wb") as out:
            while chunk := stream.read(1 << 20):
                written += len(chunk)
                if written > max_bytes:
                    out.close()
                    tmp.unlink(missing_ok=True)
                    raise StorageError(f"upload exceeds {max_bytes} bytes")
                out.write(chunk)
        tmp.replace(path)
        return f"{SCHEME}{bucket}/{key}"

    def get(self, uri: str) -> bytes:
        try:
            return self._parse(uri).read_bytes()
        except FileNotFoundError as e:
            raise KeyError(uri) from e

    def local_path(self, uri: str) -> Path:
        return self._parse(uri)

    def delete(self, uri: str) -> None:
        self._parse(uri).unlink(missing_ok=True)

    def wipe(self) -> int:
        """Delete every object in every bucket (used while repositories are in memory)."""
        count = 0
        for bucket in BUCKETS:
            base = self._root / bucket
            count += sum(1 for p in base.rglob("*") if p.is_file())
            shutil.rmtree(base, ignore_errors=True)
            base.mkdir(parents=True, exist_ok=True)
        return count

    def delete_prefix(self, bucket: str, prefix: str) -> int:
        target = self._path(bucket, prefix)
        if target.is_file():
            target.unlink()
            return 1
        if not target.exists():
            return 0
        count = sum(1 for p in target.rglob("*") if p.is_file())
        shutil.rmtree(target)
        return count
