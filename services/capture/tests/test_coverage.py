import pytest

from capture.coverage import classify_angle, yaw_closeness
from capture.domain import Angle


@pytest.mark.parametrize(
    "yaw, expected",
    [
        (0, Angle.FRONT), (10, Angle.FRONT), (-10, Angle.FRONT),
        (15, None), (-15, None),
        (25, Angle.THREE_QUARTER_LEFT), (50, Angle.THREE_QUARTER_LEFT),
        (-37, Angle.THREE_QUARTER_RIGHT),
        (55, None), (-55, None),
        (60, Angle.PROFILE_LEFT), (-60, Angle.PROFILE_RIGHT),
        (70, Angle.PROFILE_LEFT), (100, Angle.PROFILE_LEFT), (-85, Angle.PROFILE_RIGHT),
        (101, None),
    ],
)
def test_yaw_bins(yaw, expected):  # C1: positive yaw = subject turned to their own left
    assert classify_angle(yaw, 0, 0) == expected


def test_tilted_head_is_rejected():
    assert classify_angle(0, 20, 0) is None
    assert classify_angle(0, 0, 25) is None


def test_yaw_closeness_peaks_at_target():
    assert yaw_closeness(Angle.FRONT, 0) == 1.0
    assert yaw_closeness(Angle.FRONT, 10) == 0.0
