"""Binary glTF 2.0 (GLB) checks and a minimal writer, in plain Python.

The validator is what the 3D acceptance flow runs on every exported GLB before it may be
attached to a package (design.md §3.7). It checks the container, not the likeness: likeness is
judged on the rendered reference angles. Spec: https://registry.khronos.org/glTF/specs/2.0/
"""

import json
import struct
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

MAGIC = 0x46546C67  # "glTF"
CHUNK_JSON = 0x4E4F534A  # "JSON"
CHUNK_BIN = 0x004E4942  # "BIN\0"
MAX_GLB_BYTES = 256 * 1024 * 1024


class GlbError(Exception):
    """The bytes are not a GLB we accept."""


@dataclass(frozen=True)
class GlbInfo:
    byte_length: int
    meshes: int
    images: int
    generator: str | None


def validate_glb(data: bytes, max_bytes: int = MAX_GLB_BYTES) -> GlbInfo:
    """Check the GLB container, the JSON chunk and buffer bounds; return a summary."""
    if len(data) > max_bytes:
        raise GlbError(f"GLB larger than {max_bytes} bytes")
    if len(data) < 20:
        raise GlbError("too short for a GLB")
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != MAGIC:
        raise GlbError("not a GLB (bad magic)")
    if version != 2:
        raise GlbError(f"glTF container version {version}, expected 2")
    if length != len(data):
        raise GlbError("declared length does not match the data")

    offset = 12
    chunks: list[tuple[int, bytes]] = []
    while offset < length:
        if offset + 8 > length:
            raise GlbError("truncated chunk header")
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        start, end = offset + 8, offset + 8 + chunk_len
        if end > length or chunk_len % 4:
            raise GlbError("chunk out of bounds or not 4-byte aligned")
        chunks.append((chunk_type, data[start:end]))
        offset = end
    if not chunks or chunks[0][0] != CHUNK_JSON:
        raise GlbError("first chunk must be JSON")
    try:
        doc: dict[str, Any] = json.loads(chunks[0][1].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise GlbError("JSON chunk does not parse") from e
    if not isinstance(doc, dict) or doc.get("asset", {}).get("version") != "2.0":
        raise GlbError("asset.version must be 2.0")
    meshes = doc.get("meshes") or []
    if not meshes:
        raise GlbError("no meshes")

    bin_len = next((len(c) for t, c in chunks[1:] if t == CHUNK_BIN), 0)
    for i, buf in enumerate(doc.get("buffers") or []):
        if "uri" in buf:
            raise GlbError("external buffer URIs are not allowed in a delivered GLB")
        if i > 0 or int(buf.get("byteLength", 0)) > bin_len:
            raise GlbError("buffer does not fit the BIN chunk")
    for view in doc.get("bufferViews") or []:
        if int(view.get("byteOffset", 0)) + int(view["byteLength"]) > bin_len:
            raise GlbError("bufferView out of bounds")
    return GlbInfo(
        byte_length=length,
        meshes=len(meshes),
        images=len(doc.get("images") or []),
        generator=doc.get("asset", {}).get("generator"),
    )


def _pad(data: bytes, fill: bytes) -> bytes:
    return data + fill * (-len(data) % 4)


def write_glb(
    positions: Sequence[tuple[float, float, float]],
    indices: Sequence[int],
    generator: str = "statueto-capture",
) -> bytes:
    """A single untextured triangle mesh as GLB. Enough for tests and placeholder backends."""
    if not positions or len(indices) % 3 or any(i >= len(positions) or i < 0 for i in indices):
        raise ValueError("need positions and a whole number of triangles with valid indices")
    pos = b"".join(struct.pack("<fff", *p) for p in positions)
    idx = _pad(b"".join(struct.pack("<I", i) for i in indices), b"\x00")
    binary = idx + pos
    lo = [min(p[k] for p in positions) for k in range(3)]
    hi = [max(p[k] for p in positions) for k in range(3)]
    doc = {
        "asset": {"version": "2.0", "generator": generator},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 1}, "indices": 0}]}],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": len(indices) * 4, "target": 34963},
            {"buffer": 0, "byteOffset": len(idx), "byteLength": len(pos), "target": 34962},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5125, "count": len(indices), "type": "SCALAR"},
            {"bufferView": 1, "componentType": 5126, "count": len(positions), "type": "VEC3",
             "min": lo, "max": hi},
        ],
    }
    js = _pad(json.dumps(doc, separators=(",", ":")).encode(), b" ")
    total = 12 + 8 + len(js) + 8 + len(binary)
    return (
        struct.pack("<III", MAGIC, 2, total)
        + struct.pack("<II", len(js), CHUNK_JSON) + js
        + struct.pack("<II", len(binary), CHUNK_BIN) + binary
    )
