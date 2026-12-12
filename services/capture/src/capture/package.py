"""Build immutable, versioned identity packages (design.md §3.6, ADR-0002).

A package version has an immutable core (everything that describes the asset) and two
bindings that are attached later without creating a version or editing the core:
`permitted_uses_ref` (the listing, per asset) and `provider_handles` (per version).
`content_hash` covers the core only, minus `created_at`.
"""

import copy
import hashlib
import json
import os
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import cache
from pathlib import Path
from typing import Any, Literal, Protocol

import jsonschema

from capture import PIPELINE_VERSION
from capture.domain import ANGLE_ORDER, Angle

SCHEMA_ID = "identity-package/v1"
IdentityKind = Literal["real_creator", "fictional", "synthetic"]
Source = Literal["guided_video", "multi_angle_photos", "generated"]

# I-3: none of these may appear as a key anywhere in a package.
FORBIDDEN_KEYS = frozenset(
    {"raw", "raw_frames", "frames", "template", "templates", "embedding", "embeddings",
     "liveness", "verification", "verification_document", "selfie"}
)


class FictionalOnlyViolation(Exception):
    """Raised when FICTIONAL_ONLY is on and a real-creator package is requested."""


class PackageIntegrityError(Exception):
    """Raised when a package would break the contract or an invariant."""


@dataclass(frozen=True)
class Reference:
    angle: Angle
    uri: str
    sha256: str
    width: int
    height: int


@dataclass(frozen=True)
class Reconstruction:
    backend: str
    version: str
    quality_score: float


def _contracts_dir() -> Path:
    override = os.environ.get("CAPTURE_CONTRACTS_DIR")
    if override:
        return Path(override)
    return Path(__file__).resolve().parents[4] / "contracts"


@cache
def load_schema() -> dict[str, Any]:
    path = _contracts_dir() / "identity-package.v1.schema.json"
    with path.open(encoding="utf-8") as f:
        schema: dict[str, Any] = json.load(f)
    return schema


def _canonical(obj: Any) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def content_hash(core: dict[str, Any]) -> str:
    hashed = copy.deepcopy(core)
    for key in ("content_hash", "version", "permitted_uses_ref", "provider_handles"):
        hashed.pop(key, None)
    hashed.get("provenance", {}).pop("created_at", None)
    return "sha256:" + hashlib.sha256(_canonical(hashed)).hexdigest()


def find_forbidden_keys(obj: Any, path: str = "") -> list[str]:
    hits: list[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            here = f"{path}.{k}" if path else str(k)
            if str(k).lower() in FORBIDDEN_KEYS:
                hits.append(here)
            hits.extend(find_forbidden_keys(v, here))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            hits.extend(find_forbidden_keys(v, f"{path}[{i}]"))
    return hits


class PackageStore(Protocol):
    """Versions are inserted in order and never updated (I-4); bindings live apart."""

    def latest_core(self, asset_id: str) -> dict[str, Any] | None: ...
    def insert(self, core: dict[str, Any]) -> None: ...
    def bind_listing(self, asset_id: str, listing_id: str) -> None: ...
    def bind_provider_handle(
        self, asset_id: str, version: int, provider: str, handle: str
    ) -> None: ...
    def unbind_all(self, asset_id: str) -> None: ...
    def erase_asset(self, asset_id: str) -> None: ...
    def get(self, asset_id: str, version: int) -> dict[str, Any]: ...


class InMemoryPackageStore:
    """Reference store for unit tests and the CLI. The service uses `capture.postgres`."""

    def __init__(self) -> None:
        self._versions: dict[str, list[bytes]] = {}
        self._listing: dict[str, str] = {}
        self._handles: dict[tuple[str, int], dict[str, str]] = {}

    def latest_core(self, asset_id: str) -> dict[str, Any] | None:
        versions = self._versions.get(asset_id)
        return json.loads(versions[-1]) if versions else None

    def insert(self, core: dict[str, Any]) -> None:
        versions = self._versions.setdefault(core["asset_id"], [])
        if core["version"] != len(versions) + 1:
            raise PackageIntegrityError("versions must be inserted in order and never replaced")
        versions.append(_canonical(core))

    def bind_listing(self, asset_id: str, listing_id: str) -> None:
        if asset_id not in self._versions:
            raise KeyError(asset_id)
        self._listing[asset_id] = listing_id

    def bind_provider_handle(self, asset_id: str, version: int, provider: str, handle: str) -> None:
        self._get_core(asset_id, version)
        self._handles.setdefault((asset_id, version), {})[provider] = handle

    def unbind_all(self, asset_id: str) -> None:
        """Withdrawal: drop listing and provider bindings (adapters delete remote identities)."""
        self._listing.pop(asset_id, None)
        for key in [k for k in self._handles if k[0] == asset_id]:
            del self._handles[key]

    def erase_asset(self, asset_id: str) -> None:
        """Erasure (withdrawal or expiry of consent): remove every version and binding.

        Immutability (I-4) forbids editing a version; it does not prevent erasing an asset.
        """
        self._versions.pop(asset_id, None)
        self.unbind_all(asset_id)

    def get(self, asset_id: str, version: int) -> dict[str, Any]:
        pkg = self._get_core(asset_id, version)
        pkg["permitted_uses_ref"] = self._listing.get(asset_id)
        pkg["provider_handles"] = dict(self._handles.get((asset_id, version), {}))
        return pkg

    def _get_core(self, asset_id: str, version: int) -> dict[str, Any]:
        versions = self._versions.get(asset_id, [])
        if not 1 <= version <= len(versions):
            raise KeyError(f"{asset_id} v{version}")
        core: dict[str, Any] = json.loads(versions[version - 1])
        return core


def build_package(
    *,
    store: PackageStore,
    asset_id: str,
    identity_kind: IdentityKind,
    references: Sequence[Reference],
    capture_session_id: str,
    source: Source,
    thresholds_version: str,
    turntable_uri: str | None = None,
    glb_uri: str | None = None,
    reconstruction: Reconstruction | None = None,
    fictional_only: bool = True,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Create the next package version, or return the latest if nothing changed.

    Returns the served package (core + current bindings).
    """
    if fictional_only and identity_kind == "real_creator":
        raise FictionalOnlyViolation("FICTIONAL_ONLY is on: real-creator packages are blocked")

    angles = [r.angle for r in references]
    if len(set(angles)) != len(angles):
        raise PackageIntegrityError("each angle may appear only once")
    if glb_uri is not None and reconstruction is None:
        raise PackageIntegrityError("a GLB needs reconstruction provenance that passed review")

    order = {a: i for i, a in enumerate(ANGLE_ORDER)}
    refs = sorted(references, key=lambda r: order[r.angle])
    export_formats = ["reference_bundle_png"] + (["glb"] if glb_uri else [])
    created_at = (now or datetime.now(UTC)).astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")

    core: dict[str, Any] = {
        "schema": SCHEMA_ID,
        "asset_id": asset_id,
        "version": 0,
        "identity_kind": identity_kind,
        "content_hash": "",
        "references": [
            {"angle": str(r.angle), "uri": r.uri, "sha256": r.sha256,
             "width": r.width, "height": r.height}
            for r in refs
        ],
        "preview": {"turntable_uri": turntable_uri, "glb_uri": glb_uri},
        "provenance": {
            "capture_session_id": capture_session_id,
            "source": source,
            "pipeline_version": f"{PIPELINE_VERSION} ({thresholds_version})",
            "reconstruction": (
                None if reconstruction is None else {
                    "backend": reconstruction.backend,
                    "version": reconstruction.version,
                    "quality_score": reconstruction.quality_score,
                }
            ),
            "created_at": created_at,
        },
        "export_formats": export_formats,
    }
    core["content_hash"] = content_hash(core)

    latest = store.latest_core(asset_id)
    if latest is not None and latest["content_hash"] == core["content_hash"]:
        return store.get(asset_id, latest["version"])
    core["version"] = 1 if latest is None else latest["version"] + 1

    served = {**core, "permitted_uses_ref": None, "provider_handles": {}}
    forbidden = find_forbidden_keys(served)
    if forbidden:
        raise PackageIntegrityError(f"forbidden keys in package (I-3): {forbidden}")
    try:
        jsonschema.validate(served, load_schema())
    except jsonschema.ValidationError as e:
        raise PackageIntegrityError(f"package violates {SCHEMA_ID}: {e.message}") from e

    store.insert(core)
    return store.get(asset_id, core["version"])
