"""Map head pose to one of the five standard reference angles (design.md §3.1)."""

from capture.domain import Angle

MAX_ABS_PITCH = 15.0
MAX_ABS_ROLL = 20.0

# Inclusive yaw ranges in degrees. Gaps between bins are intentional.
YAW_BINS: dict[Angle, tuple[float, float]] = {
    Angle.FRONT: (-10.0, 10.0),
    Angle.THREE_QUARTER_LEFT: (25.0, 50.0),
    Angle.THREE_QUARTER_RIGHT: (-50.0, -25.0),
    # Profile starts at 60: the landmarker often loses a face turned further than ~75.
    Angle.PROFILE_LEFT: (60.0, 100.0),
    Angle.PROFILE_RIGHT: (-100.0, -60.0),
}

TARGET_YAW: dict[Angle, float] = {a: (lo + hi) / 2 for a, (lo, hi) in YAW_BINS.items()}


def classify_angle(yaw: float, pitch: float, roll: float) -> Angle | None:
    """Return the angle bin for a pose, or None if it falls between bins or is tilted."""
    if abs(pitch) > MAX_ABS_PITCH or abs(roll) > MAX_ABS_ROLL:
        return None
    for angle, (lo, hi) in YAW_BINS.items():
        if lo <= yaw <= hi:
            return angle
    return None


def yaw_closeness(angle: Angle, yaw: float) -> float:
    """1.0 at the bin's target yaw, falling linearly to 0.0 at the bin edge."""
    lo, hi = YAW_BINS[angle]
    half_width = (hi - lo) / 2
    return max(0.0, 1.0 - abs(yaw - TARGET_YAW[angle]) / half_width)
