import hashlib
from datetime import UTC, datetime

import jsonschema
import pytest

from capture.domain import ANGLE_ORDER
from capture.ids import is_id, new_id
from capture.package import (
    FictionalOnlyViolation,
    InMemoryPackageStore,
    PackageIntegrityError,
    Reconstruction,
    Reference,
    build_package,
    find_forbidden_keys,
    load_schema,
)

NOW = datetime(2026, 12, 12, 10, 0, tzinfo=UTC)


def refs(seed: str = "a", angles=ANGLE_ORDER):
    return [
        Reference(a, f"s3://identity-packages/{seed}/{a}.png",
                  hashlib.sha256(f"{seed}{a}".encode()).hexdigest(), 2048, 2048)
        for a in angles
    ]


def build(store, asset_id, cap_id, **kw):
    args = {"store": store, "asset_id": asset_id, "identity_kind": "fictional", "references": refs(),
                "capture_session_id": cap_id, "source": "generated",
                "thresholds_version": "capture-thresholds/v1", "now": NOW}
    args.update(kw)
    return build_package(**args)


@pytest.fixture
def ids():
    return new_id("ast"), new_id("cap")


def test_package_validates_against_contract(ids):
    pkg = build(InMemoryPackageStore(), *ids)
    jsonschema.validate(pkg, load_schema())
    assert pkg["version"] == 1
    assert [r["angle"] for r in pkg["references"]] == [str(a) for a in ANGLE_ORDER]


def test_same_inputs_return_same_version(ids):  # P1
    store = InMemoryPackageStore()
    a = build(store, *ids)
    b = build(store, *ids, now=datetime(2027, 1, 1, tzinfo=UTC))
    assert (a["version"], a["content_hash"]) == (b["version"], b["content_hash"])


def test_changed_reference_creates_new_version_and_keeps_old(ids):  # P2
    store = InMemoryPackageStore()
    v1 = build(store, *ids)
    v2 = build(store, *ids, references=refs("b"))
    assert v2["version"] == 2 and v2["content_hash"] != v1["content_hash"]
    assert store.get(ids[0], 1) == v1


def test_no_forbidden_keys(ids):  # P3
    pkg = build(InMemoryPackageStore(), *ids)
    assert find_forbidden_keys(pkg) == []
    assert find_forbidden_keys({"a": [{"Liveness": 1}]}) == ["a[0].Liveness"]


def test_real_creator_blocked_when_fictional_only(ids):  # P4
    with pytest.raises(FictionalOnlyViolation):
        build(InMemoryPackageStore(), *ids, identity_kind="real_creator")
    pkg = build(InMemoryPackageStore(), *ids, identity_kind="real_creator",
                source="guided_video", fictional_only=False)
    assert pkg["identity_kind"] == "real_creator"


def test_too_few_references_rejected_by_schema(ids):  # P5
    with pytest.raises(PackageIntegrityError):
        build(InMemoryPackageStore(), *ids, references=refs(angles=ANGLE_ORDER[:2]))


def test_duplicate_angle_rejected(ids):
    with pytest.raises(PackageIntegrityError):
        build(InMemoryPackageStore(), *ids, references=refs() + refs("b")[:1])


def test_glb_requires_reconstruction_and_adds_export_format(ids):
    with pytest.raises(PackageIntegrityError):
        build(InMemoryPackageStore(), *ids, glb_uri="s3://x.glb")
    pkg = build(InMemoryPackageStore(), *ids, glb_uri="s3://x.glb",
                reconstruction=Reconstruction("spike-a", "0.1", 0.82))
    assert pkg["export_formats"] == ["reference_bundle_png", "glb"]


def test_bindings_do_not_create_versions_or_change_hash(ids):
    store = InMemoryPackageStore()
    v1 = build(store, *ids)
    listing = new_id("lst")
    store.bind_listing(ids[0], listing)
    store.bind_provider_handle(ids[0], 1, "higgsfield_soul_id", "soul_123")
    served = store.get(ids[0], 1)
    assert served["permitted_uses_ref"] == listing
    assert served["provider_handles"] == {"higgsfield_soul_id": "soul_123"}
    assert served["content_hash"] == v1["content_hash"]
    assert build(store, *ids)["version"] == 1
    store.unbind_all(ids[0])
    assert store.get(ids[0], 1)["provider_handles"] == {}


def test_store_refuses_out_of_order_insert(ids):
    store = InMemoryPackageStore()
    pkg = build(store, *ids)
    with pytest.raises(PackageIntegrityError):
        store.insert({**pkg, "version": 1})


def test_ids_have_prefix_and_ulid_shape():
    value = new_id("cap", now_ms=1_700_000_000_000)
    assert is_id(value, "cap") and not is_id(value, "ast")
    with pytest.raises(ValueError):
        new_id("xyz")
