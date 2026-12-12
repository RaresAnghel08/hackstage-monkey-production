import numpy as np
import pytest

from capture.pose import euler_from_matrix, matrix_from_euler


@pytest.mark.parametrize("yaw,pitch,roll", [(0, 0, 0), (30, 5, -3), (-85, -10, 12), (60, 14, 0)])
def test_round_trip(yaw, pitch, roll):
    got = euler_from_matrix(matrix_from_euler(yaw, pitch, roll))
    assert np.allclose(got, (yaw, pitch, roll), atol=1e-6)


def test_scale_is_ignored():
    m = matrix_from_euler(40, 0, 0)
    m[:3, :3] *= 3.7
    assert euler_from_matrix(m)[0] == pytest.approx(40)


def test_positive_yaw_points_nose_to_image_right():
    """Subject turns to their own left -> nose toward +x for an unmirrored camera."""
    nose = matrix_from_euler(30, 0, 0)[:3, :3] @ np.array([0.0, 0.0, 1.0])
    assert nose[0] > 0


def test_positive_pitch_is_chin_up():
    nose = matrix_from_euler(0, 10, 0)[:3, :3] @ np.array([0.0, 0.0, 1.0])
    assert nose[1] > 0  # metric space is y-up


def test_bad_shape_rejected():
    with pytest.raises(ValueError):
        euler_from_matrix(np.eye(2))
