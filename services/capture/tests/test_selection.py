from capture.domain import Angle, Reason
from capture.selection import select_references
from conftest import box_blur, checkerboard, observation

POSES = {
    Angle.FRONT: 0, Angle.THREE_QUARTER_LEFT: 37, Angle.THREE_QUARTER_RIGHT: -37,
    Angle.PROFILE_LEFT: 85, Angle.PROFILE_RIGHT: -85,
}


def full_sweep(**overrides):
    return [observation(frame_id=a.value, yaw=y, **overrides) for a, y in POSES.items()]


def test_complete_sweep_selects_all_five():
    report = select_references(full_sweep())
    assert report.complete
    assert set(report.selected) == set(POSES)


def test_picks_highest_scoring_frame():  # S1
    frames = [
        observation(frame_id="edge", yaw=9),
        observation(frame_id="center", yaw=0),
        observation(frame_id="blurred", yaw=0, face_crop=box_blur(checkerboard())),
    ]
    report = select_references(frames)
    assert report.selected[Angle.FRONT].frame_id == "center"


def test_missing_angle_reports_most_frequent_reason():  # S2
    frames = [f for f in full_sweep() if f.frame_id != Angle.PROFILE_RIGHT.value]
    frames += [
        observation(frame_id="pr1", yaw=-85, face_crop=box_blur(checkerboard())),
        observation(frame_id="pr2", yaw=-85, face_crop=box_blur(checkerboard())),
        observation(frame_id="pr3", yaw=-85, face_height_px=100),
    ]
    frames = [f for f in frames if f.frame_id != Angle.PROFILE_LEFT.value]
    report = select_references(frames)
    assert report.missing == {
        Angle.PROFILE_LEFT: Reason.ANGLE_NOT_CAPTURED,
        Angle.PROFILE_RIGHT: Reason.TOO_BLURRY,
    }
    assert report.retake_angles() == [Angle.PROFILE_LEFT, Angle.PROFILE_RIGHT]


def test_retake_keeps_previously_accepted_angles():
    first = select_references([f for f in full_sweep() if f.yaw >= 0])
    assert set(first.missing) == {Angle.THREE_QUARTER_RIGHT, Angle.PROFILE_RIGHT}
    retake = [observation(frame_id="r1", yaw=-37), observation(frame_id="r2", yaw=-85)]
    second = select_references(retake, keep=first.selected)
    assert second.complete
    assert second.selected[Angle.FRONT].frame_id == Angle.FRONT.value


def test_frames_between_bins_are_ignored():
    report = select_references([observation(yaw=60)])
    assert all(r is Reason.ANGLE_NOT_CAPTURED for r in report.missing.values())
