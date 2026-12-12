import numpy as np

from capture.domain import Angle, Reason
from capture.quality import assess, exposure, lighting_ratio, sharpness, to_gray
from conftest import box_blur, checkerboard, observation


def test_sharp_image_passes_and_blurred_fails():  # Q1
    sharp = checkerboard()
    blurred = box_blur(sharp)
    assert sharpness(sharp) > 100 > sharpness(blurred)
    assert assess(observation(face_crop=sharp), Angle.FRONT).passed
    result = assess(observation(face_crop=blurred), Angle.FRONT)
    assert Reason.TOO_BLURRY in result.reasons


def test_dark_and_bright_images_fail():  # Q2
    dark = checkerboard(low=0, high=40)
    bright = checkerboard(low=220, high=255)
    assert Reason.TOO_DARK in assess(observation(face_crop=dark), Angle.FRONT).reasons
    assert Reason.TOO_BRIGHT in assess(observation(face_crop=bright), Angle.FRONT).reasons


def test_uneven_lighting_checked_for_front_not_profile():  # Q3
    img = checkerboard()
    img[:, :128] *= 0.4
    assert lighting_ratio(img) < 0.6
    assert Reason.UNEVEN_LIGHTING in assess(observation(face_crop=img), Angle.FRONT).reasons
    profile = assess(observation(face_crop=img, yaw=85), Angle.PROFILE_LEFT)
    assert Reason.UNEVEN_LIGHTING not in profile.reasons


def test_small_occluded_and_expressive_faces_fail():  # Q4
    r = assess(
        observation(face_height_px=200, landmark_visibility=0.5, blendshapes={"jawOpen": 0.7}),
        Angle.FRONT,
    )
    assert set(r.reasons) == {Reason.FACE_TOO_SMALL, Reason.FACE_OCCLUDED, Reason.NOT_NEUTRAL}


def test_rgb_converts_to_gray():
    rgb = np.stack([checkerboard()] * 3, axis=-1)
    assert np.allclose(to_gray(rgb), checkerboard())


def test_exposure_clipping_fraction():
    img = np.full((10, 10), 128.0)
    img[0, :] = 0
    e = exposure(img)
    assert e.clipped_low == 0.1 and e.clipped_high == 0.0


def test_tiny_image_has_zero_sharpness():
    assert sharpness(np.zeros((2, 2))) == 0.0
