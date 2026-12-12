"""Full-head 3D scan by photogrammetry, on the CPU, with free tools (ADR capture-0008).

clip (phone, ~30 s) -> sharpest frame per time slice -> head-only masks (MediaPipe selfie
multiclass: hair + face skin + accessories) -> COLMAP (camera poses, CPU SIFT) -> OpenMVS
(dense cloud, mesh, texture) -> GLB.

Why masks: when the person turns their head in front of a still phone, the background and the
shoulders do not move with the head. Left in, they would pull the camera solve toward the room.
Masked frames make the head the only thing that is seen, which is equivalent to the camera
orbiting a still head (the other way to scan: a helper walks the phone around you).

Everything runs locally. Frames live in a work directory under the C3 bucket and are deleted
when the job ends, whatever the outcome (architecture.md section 9).
"""

from __future__ import annotations

import hashlib
import itertools
import logging
import os
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, BinaryIO

import numpy as np
from numpy.typing import NDArray
from PIL import Image

from capture.consent import ConsentError
from capture.quality import sharpness, to_gray

if TYPE_CHECKING:
    from capture.service import CaptureService

log = logging.getLogger(__name__)

DEFAULT_TOOLS_DIR = Path(__file__).resolve().parents[2] / "tools"
MAX_SIDE = 1600  # long side of frames handed to COLMAP; detail vs. CPU time
DEFAULT_FRAMES = 72
MAX_BLACK_TEXTURE = 0.05  # share of near-black texels in the used atlas before falling back
EMPTY_TEXEL = (255, 127, 39)  # OpenMVS --empty-color default 16744231: unused atlas space

# MediaPipe selfie_multiclass_256x256 categories.
HAIR, BODY_SKIN, FACE_SKIN, CLOTHES, OTHERS = 1, 2, 3, 4, 5
HEAD_CLASSES = (HAIR, FACE_SKIN, OTHERS)


class ScanError(Exception):
    """The scan could not produce a model; the message is safe to show the owner."""


# --------------------------------------------------------------------------- frames


def _downscale(rgb: NDArray[np.uint8], max_side: int = MAX_SIDE) -> NDArray[np.uint8]:
    h, w = rgb.shape[:2]
    scale = max_side / max(h, w)
    if scale >= 1:
        return rgb
    img = Image.fromarray(rgb).resize((round(w * scale), round(h * scale)), Image.Resampling.LANCZOS)
    return np.asarray(img, dtype=np.uint8)


def _iter_video(path: Path, mirrored: bool) -> Iterator[NDArray[np.uint8]]:
    import cv2

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise ScanError("The clip could not be opened.")
    try:
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            yield np.ascontiguousarray(rgb[:, ::-1] if mirrored else rgb, dtype=np.uint8)
    finally:
        cap.release()


def select_frames(path: Path, count: int = DEFAULT_FRAMES, mirrored: bool = False) -> list[NDArray[np.uint8]]:
    """Split the clip into `count` equal time slices and keep the sharpest frame of each.

    Uniform in time means uniform around the head for a steady turn or orbit, and the
    sharpest-per-slice rule drops motion-blurred frames without losing coverage.
    """
    frames = [_downscale(f) for f in _iter_video(path, mirrored)]
    if len(frames) < 12:
        raise ScanError("The clip is too short. Record at least 15 seconds.")
    count = min(count, len(frames))
    edges = np.linspace(0, len(frames), count + 1).astype(int)
    picked: list[NDArray[np.uint8]] = []
    for lo, hi in itertools.pairwise(edges):
        if hi <= lo:
            continue
        best = max(range(lo, hi), key=lambda i: _center_sharpness(frames[i]))
        picked.append(frames[best])
    return picked


def _center_sharpness(rgb: NDArray[np.uint8]) -> float:
    h, w = rgb.shape[:2]
    return sharpness(to_gray(rgb[h // 6 : h - h // 6, w // 6 : w - w // 6]))


# --------------------------------------------------------------------------- masks


class HeadMasker:
    """Hair + face skin (+ accessories such as earrings) from MediaPipe's selfie segmenter."""

    def __init__(self, model_path: str | Path) -> None:
        path = Path(model_path)
        if not path.is_file():
            raise FileNotFoundError(f"segmenter model missing at {path}; run: python -m capture.cli fetch-model")
        import mediapipe as mp
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision

        self._mp = mp
        self._seg = vision.ImageSegmenter.create_from_options(
            vision.ImageSegmenterOptions(
                base_options=mp_python.BaseOptions(model_asset_path=str(path)),
                running_mode=vision.RunningMode.IMAGE,
                output_category_mask=True,
                output_confidence_masks=False,
            )
        )

    def mask(self, rgb: NDArray[np.uint8]) -> NDArray[np.uint8]:
        """255 on the head, 0 elsewhere; only the largest head region is kept (drops hands)."""
        import cv2

        image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
        classes = self._seg.segment(image).category_mask.numpy_view()
        head = np.isin(classes, HEAD_CLASSES).astype(np.uint8)
        n, labels, stats, _ = cv2.connectedComponentsWithStats(head, connectivity=8)
        if n <= 1:
            return np.zeros(head.shape, np.uint8)
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        out = (labels == largest).astype(np.uint8) * 255
        # A thin dilation keeps the hairline and ear rims that the 256x256 model rounds off.
        k = max(3, round(min(out.shape) * 0.006) | 1)
        return np.asarray(cv2.dilate(out, np.ones((k, k), np.uint8)), dtype=np.uint8)

    def close(self) -> None:
        self._seg.close()


def write_masked(frames: list[NDArray[np.uint8]], masker: HeadMasker, images: Path, masks: Path) -> int:
    """Writes frame_NNN.jpg with a black background plus COLMAP masks (frame_NNN.jpg.png)."""
    for d in (images, masks):
        d.mkdir(parents=True, exist_ok=True)
    kept = 0
    for frame in frames:
        m = masker.mask(frame)
        if m.mean() < 255 * 0.02:  # head under 2 % of the frame: nothing useful
            continue
        name = f"frame_{kept:03d}.jpg"
        cut = (frame * (m[..., None] > 0)).astype(np.uint8)
        Image.fromarray(cut).save(images / name, quality=95)
        Image.fromarray(m).save(masks / f"{name}.png")
        kept += 1
    return kept


# --------------------------------------------------------------------------- tools


@dataclass(frozen=True)
class Tools:
    colmap: Path
    openmvs: Path  # directory holding InterfaceCOLMAP.exe, DensifyPointCloud.exe, ...

    @classmethod
    def find(cls, root: Path = DEFAULT_TOOLS_DIR) -> Tools:
        colmap = next((p for p in root.rglob("colmap.exe")), None) or next(
            (p for p in root.rglob("colmap")), None
        )
        mvs = next((p.parent for p in root.rglob("DensifyPointCloud*") if p.is_file()), None)
        if colmap is None or mvs is None:
            raise ScanError(
                f"COLMAP or OpenMVS not found under {root}. See docs/capture/scan3d.md for the one-time setup."
            )
        return cls(colmap=colmap, openmvs=mvs)

    def mvs(self, name: str) -> Path:
        exe = self.openmvs / (name + (".exe" if os.name == "nt" else ""))
        if not exe.is_file():
            raise ScanError(f"OpenMVS tool {name} is missing.")
        return exe


@dataclass
class Stage:
    name: str
    seconds: float


@dataclass
class ScanResult:
    glb: bytes
    frames_used: int
    images_registered: int
    stages: list[Stage] = field(default_factory=list)


Progress = Callable[[str], None]


def _run(cmd: list[str | Path], cwd: Path, timeout: int, log: Path) -> None:
    with log.open("ab") as out:
        out.write(("\n$ " + " ".join(str(c) for c in cmd) + "\n").encode())
        out.flush()
        proc = subprocess.run(
            [str(c) for c in cmd], cwd=cwd, stdout=out, stderr=subprocess.STDOUT, timeout=timeout, check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    if proc.returncode != 0:
        tail = log.read_text(encoding="utf-8", errors="replace").strip().splitlines()[-4:]
        raise ScanError(f"{Path(str(cmd[0])).stem} failed: {' | '.join(tail)[-400:]}")


def reconstruct(work: Path, tools: Tools, progress: Progress = lambda _: None, threads: int | None = None) -> ScanResult:
    """Runs COLMAP + OpenMVS on work/images (+ work/masks) and returns the textured GLB."""
    images, masks = work / "images", work / "masks"
    log = work / "tools.log"
    n = len(list(images.glob("*.jpg")))
    if n < 12:
        raise ScanError("Too few usable frames: keep your head in view and the light even.")
    threads = threads or max(1, (os.cpu_count() or 4) - 1)
    stages: list[Stage] = []

    def stage(name: str, cmd: list[str | Path], timeout: int, cwd: Path = work) -> None:
        progress(name)
        t = time.perf_counter()
        _run(cmd, cwd, timeout, log)
        stages.append(Stage(name, round(time.perf_counter() - t, 1)))

    db, sparse, dense = work / "db.db", work / "sparse", work / "dense"
    sparse.mkdir(exist_ok=True)
    c = tools.colmap
    stage("features", [c, "feature_extractor", "--database_path", db, "--image_path", images,
                       "--ImageReader.mask_path", masks, "--ImageReader.single_camera", "1",
                       "--ImageReader.camera_model", "SIMPLE_RADIAL",
                       *_gpu_flag(c, "feature_extractor", threads)], 1800)
    stage("matching", [c, "exhaustive_matcher", "--database_path", db,
                       *_gpu_flag(c, "exhaustive_matcher", threads)], 2400)
    stage("cameras", [c, "mapper", "--database_path", db, "--image_path", images,
                      "--output_path", sparse, "--Mapper.num_threads", str(threads)], 2400)
    model = _largest_model(sparse)
    registered = _registered_images(c, model, work, log)
    if registered < 10:
        raise ScanError("Only a few frames lined up. Turn more slowly, with even light and a plain background.")
    stage("undistort", [c, "image_undistorter", "--image_path", images, "--input_path", model,
                        "--output_path", dense, "--output_type", "COLMAP", "--max_image_size", str(MAX_SIDE)], 1200)
    mvs = tools.mvs
    stage("import", [mvs("InterfaceCOLMAP"), "-i", dense, "-o", work / "scene.mvs",
                     "--image-folder", dense / "images"], 600)
    stage("dense", [mvs("DensifyPointCloud"), "-i", "scene.mvs", "-o", "scene_dense.mvs",
                    "--resolution-level", "1", "--max-threads", str(threads)], 5400)
    stage("mesh", [mvs("ReconstructMesh"), "-i", "scene_dense.mvs", "-p", "scene_dense.ply",
                   "-o", "scene_dense_mesh.ply", "--max-threads", str(threads)], 3600)
    texture: list[str | Path] = [mvs("TextureMesh"), "-i", "scene_dense.mvs", "-m", "scene_dense_mesh.ply",
               "--export-type", "glb", "--max-threads", str(threads)]
    stage("texture", [*texture, "-o", "head.glb"], 3600)
    out = _textured(work, "head")
    # Seam leveling evens out light between views, but on some meshes OpenMVS's solver blacks out
    # the inside of most texture patches. Check the atlas; if it went dark, texture without it.
    if _black_share(work, "head") > MAX_BLACK_TEXTURE:
        stage("texture_flat", [*texture, "-o", "head_flat.glb",
                               "--global-seam-leveling", "0", "--local-seam-leveling", "0"], 3600)
        out = _textured(work, "head_flat")
    glb = embed_external_images(out.read_bytes(), out.parent)
    return ScanResult(glb=glb, frames_used=n, images_registered=registered, stages=stages)


def _textured(work: Path, stem: str) -> Path:
    out = work / f"{stem}.glb"
    if not out.is_file():
        raise ScanError("Texturing finished without a GLB.")
    return out


def _black_share(work: Path, stem: str) -> float:
    """Share of near-black texels among the atlas texels OpenMVS actually used."""
    used = black = 0
    for png in sorted(work.glob(f"{stem}_*.png")):
        a = np.asarray(Image.open(png).convert("RGB"), dtype=np.int16)
        in_use = np.abs(a - np.array(EMPTY_TEXEL)).sum(-1) > 30
        used += int(in_use.sum())
        black += int(((a.sum(-1) < 30) & in_use).sum())
    return black / used if used else 0.0


def embed_external_images(glb: bytes, base: Path) -> bytes:
    """OpenMVS writes the texture next to the GLB (images[].uri). Move it into the BIN chunk so
    the GLB is self-contained; the work folder, and the PNG in it, is deleted after the job."""
    import json
    import struct

    magic, version, _ = struct.unpack_from("<4sII", glb, 0)
    if magic != b"glTF" or version != 2:
        raise ScanError("Texturing produced an invalid GLB.")
    json_len, _json_type = struct.unpack_from("<I4s", glb, 12)
    doc = json.loads(glb[20 : 20 + json_len])
    rest = glb[20 + json_len :]
    binary = b""
    if len(rest) >= 8:
        bin_len, bin_type = struct.unpack_from("<I4s", rest, 0)
        if bin_type == b"BIN\x00":
            binary = rest[8 : 8 + bin_len]
    images = doc.get("images", [])
    if not any("uri" in img and not str(img["uri"]).startswith("data:") for img in images):
        return glb
    buffer = bytearray(binary)
    views = doc.setdefault("bufferViews", [])
    root = base.resolve()
    for img in images:
        uri = img.get("uri")
        if not uri or str(uri).startswith("data:"):
            continue
        path = (base / uri).resolve()
        if not path.is_relative_to(root) or not path.is_file():
            raise ScanError("Texturing finished without its texture image.")
        data = path.read_bytes()
        while len(buffer) % 4:
            buffer.append(0)
        views.append({"buffer": 0, "byteOffset": len(buffer), "byteLength": len(data)})
        buffer += data
        img.pop("uri")
        img["bufferView"] = len(views) - 1
        img["mimeType"] = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    while len(buffer) % 4:
        buffer.append(0)
    if doc.get("buffers"):
        doc["buffers"][0]["byteLength"] = len(buffer)
        doc["buffers"][0].pop("uri", None)
    else:
        doc["buffers"] = [{"byteLength": len(buffer)}]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(buffer)
    return (struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(js), b"JSON") + js
            + struct.pack("<I4s", len(buffer), b"BIN\x00") + bytes(buffer))


_HELP_CACHE: dict[tuple[str, str], str] = {}


def _gpu_flag(colmap: Path, command: str, threads: int) -> list[str]:
    """CPU-only flags; COLMAP 3.x calls them SiftExtraction/SiftMatching, 4.x FeatureExtraction/FeatureMatching."""
    key = (str(colmap), command)
    if key not in _HELP_CACHE:
        proc = subprocess.run([str(colmap), command, "-h"], capture_output=True, text=True, timeout=60, check=False,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        _HELP_CACHE[key] = proc.stdout + proc.stderr
    text = _HELP_CACHE[key]
    flags: list[str] = []
    for prefix in ("FeatureExtraction", "SiftExtraction", "FeatureMatching", "SiftMatching"):
        if f"--{prefix}.use_gpu" in text:
            flags += [f"--{prefix}.use_gpu", "0"]
        if f"--{prefix}.num_threads" in text:
            flags += [f"--{prefix}.num_threads", str(threads)]
    return flags


def _largest_model(sparse: Path) -> Path:
    models = [p for p in sparse.iterdir() if p.is_dir() and (p / "images.bin").exists()]
    if not models:
        raise ScanError("The frames could not be lined up into one scene. Turn more slowly, in even light.")
    return max(models, key=lambda p: (p / "images.bin").stat().st_size)


def _registered_images(colmap: Path, model: Path, work: Path, log: Path) -> int:
    txt = work / "model_txt"
    txt.mkdir(exist_ok=True)
    _run([colmap, "model_converter", "--input_path", model, "--output_path", txt, "--output_type", "TXT"], work, 300, log)
    lines = [ln for ln in (txt / "images.txt").read_text(encoding="utf-8").splitlines() if ln and not ln.startswith("#")]
    return len(lines) // 2


# --------------------------------------------------------------------------- one job


@dataclass
class Scan3DJob:
    """In-memory status of one 3D scan, shown in the dev UI and on the phone."""

    state: str = "queued"  # queued | running | done | failed
    stage: str = "queued"
    message: str | None = None
    started_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    frames_used: int | None = None
    images_registered: int | None = None
    stages: list[dict[str, Any]] = field(default_factory=list)
    glb_uri: str | None = None

    def to_dict(self) -> dict[str, Any]:
        end = self.finished_at or time.time()
        return {
            "state": self.state, "stage": self.stage, "message": self.message,
            "elapsed_s": round(end - self.started_at), "frames_used": self.frames_used,
            "images_registered": self.images_registered, "stages": self.stages,
            "has_model": self.glb_uri is not None,
        }


def run_scan(
    clip: Path, work: Path, *, segmenter: Path, tools: Tools, job: Scan3DJob,
    mirrored: bool = False, frames: int = DEFAULT_FRAMES,
) -> bytes:
    """Clip in, GLB out. Always removes `work` (frames, masks, intermediate scenes)."""
    try:
        job.state, job.stage = "running", "frames"
        picked = select_frames(clip, frames, mirrored)
        job.stage = "masks"
        masker = HeadMasker(segmenter)
        try:
            kept = write_masked(picked, masker, work / "images", work / "masks")
        finally:
            masker.close()
        del picked
        job.frames_used = kept

        def progress(name: str) -> None:
            job.stage = name

        result = reconstruct(work, tools, progress)
        job.images_registered = result.images_registered
        job.stages = [{"name": s.name, "seconds": s.seconds} for s in result.stages]
        return result.glb
    finally:
        shutil.rmtree(work, ignore_errors=True)


# --------------------------------------------------------------------------- manager


class Scan3DManager:
    """One scan at a time, in a background thread; status per capture session (dev/self-test)."""

    def __init__(
        self,
        service: CaptureService,
        segmenter: Path | None = None,
        tools_root: Path = DEFAULT_TOOLS_DIR,
        runner: Callable[..., bytes] = run_scan,
    ) -> None:
        from capture.model import SEGMENTER_PATH

        self._service = service
        self._segmenter = segmenter or SEGMENTER_PATH
        self._tools_root = tools_root
        self._runner = runner
        self._jobs: dict[str, Scan3DJob] = {}
        self._one_at_a_time = threading.Lock()

    def missing(self) -> str | None:
        """Why scans cannot run on this machine, or None."""
        if not self._segmenter.is_file():
            return "segmenter model missing: python -m capture.cli fetch-model"
        try:
            Tools.find(self._tools_root)
        except ScanError as e:
            return str(e)
        return None

    def start(self, session_id: str, stream: BinaryIO, filename: str, mirrored: bool = False) -> Scan3DJob:
        from capture.service import MAX_UPLOAD_BYTES, VIDEO_SUFFIXES
        from capture.storage import RAW

        reason = self.missing()
        if reason:
            raise ScanError(reason)
        session = self._service.sessions.get(session_id)
        if session.consent is not None:
            session.consent.check(self._service.now())
        current = self._jobs.get(session_id)
        if current is not None and current.state in {"queued", "running"}:
            raise ScanError("A 3D scan is already running for this session.")
        suffix = Path(filename).suffix.lower()
        if suffix not in VIDEO_SUFFIXES:
            raise ScanError(f"Unsupported clip type {suffix or '(none)'}.")
        uri = self._service.storage.put_stream(
            RAW, f"{session.id}/scan3d/{uuid.uuid4().hex}{suffix}", stream, MAX_UPLOAD_BYTES
        )
        job = Scan3DJob()
        self._jobs[session_id] = job
        threading.Thread(
            target=self._run, args=(session_id, uri, mirrored, job), name="scan3d", daemon=True
        ).start()
        return job

    def _run(self, session_id: str, clip_uri: str, mirrored: bool, job: Scan3DJob) -> None:
        from capture.glb import validate_glb
        from capture.storage import PACKAGES

        storage = self._service.storage
        try:
            job.stage = "waiting"
            with self._one_at_a_time:
                job.started_at = time.time()
                work = Path(tempfile.mkdtemp(prefix="statueto-scan3d-"))
                with storage.open_local(clip_uri) as clip:
                    glb = self._runner(clip, work, segmenter=self._segmenter,
                                       tools=Tools.find(self._tools_root), job=job, mirrored=mirrored)
            validate_glb(glb)
            session = self._service.sessions.get(session_id)
            if session.consent is not None:  # consent may have ended while the scan ran
                session.consent.check(self._service.now())
            digest = hashlib.sha256(glb).hexdigest()
            job.glb_uri = storage.put(PACKAGES, f"{session.asset_id}/scan3d/{digest}.glb", glb)
            job.state, job.stage = "done", "done"
            self._service.outbox.emit(
                "scan3d.completed", {"capture_session_id": session_id, "asset_id": session.asset_id,
                                     "glb_sha256": digest}, self._service.now(),
            )
        except ScanError as e:
            job.state, job.message = "failed", str(e)
        except ConsentError:
            job.state, job.message = "failed", "Consent ended before the scan finished; nothing was kept."
        except Exception as e:
            log.exception("3D scan failed")
            job.state, job.message = "failed", f"Unexpected error ({type(e).__name__})."
        finally:
            job.finished_at = time.time()
            try:
                storage.delete(clip_uri)
            except Exception:
                log.exception("could not delete the scan clip")

    def status(self, session_id: str) -> dict[str, Any] | None:
        job = self._jobs.get(session_id)
        return None if job is None else job.to_dict()

    def model(self, session_id: str) -> bytes:
        job = self._jobs.get(session_id)
        if job is None or job.glb_uri is None:
            raise KeyError("no 3D model for this session")
        return self._service.storage.get(job.glb_uri)

    def forget(self, session_ids: Iterable[str]) -> None:
        """After withdrawal (the GLB itself is erased with the asset's C2 prefix)."""
        for sid in session_ids:
            self._jobs.pop(sid, None)
