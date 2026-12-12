"""Private 2D turntable preview from the five references (pipeline stage S7)."""

import io

from PIL import Image

from capture.domain import Angle

TURNTABLE_ORDER = (
    Angle.FRONT, Angle.THREE_QUARTER_LEFT, Angle.PROFILE_LEFT, Angle.THREE_QUARTER_LEFT,
    Angle.FRONT, Angle.THREE_QUARTER_RIGHT, Angle.PROFILE_RIGHT, Angle.THREE_QUARTER_RIGHT,
)


def make_turntable(references: dict[Angle, bytes], size: int = 512, ms_per_frame: int = 350) -> bytes:
    """Animated WebP that sweeps left and right through the available angles."""
    frames: list[Image.Image] = []
    for angle in TURNTABLE_ORDER:
        data = references.get(angle)
        if data is None:
            continue
        with Image.open(io.BytesIO(data)) as img:
            frames.append(img.convert("RGB").resize((size, size), Image.Resampling.LANCZOS))
    if not frames:
        raise ValueError("no references to preview")
    buf = io.BytesIO()
    frames[0].save(
        buf, format="WEBP", save_all=True, append_images=frames[1:],
        duration=ms_per_frame, loop=0, quality=85, method=4,
    )
    return buf.getvalue()
