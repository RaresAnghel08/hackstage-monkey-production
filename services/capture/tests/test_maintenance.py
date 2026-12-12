import threading

import pytest
from test_consent import consent
from test_service import ALL, Clock, png_bytes, raw_files

from capture.config import Settings
from capture.maintenance import PurgeLoop
from capture.service import CaptureService
from capture.session import InvalidTransition, SessionState
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import ScriptedAnalyzer


class FakeService:
    def __init__(self, fail: bool = False) -> None:
        self.calls = 0
        self.fail = fail
        self.called = threading.Event()

    def purge(self):
        self.calls += 1
        self.called.set()
        if self.fail:
            raise RuntimeError("database down")
        return ["cap_x"]


def test_run_once_counts_and_survives_errors():
    assert PurgeLoop(FakeService(), 60).run_once() == 1
    assert PurgeLoop(FakeService(fail=True), 60).run_once() == 0
    with pytest.raises(ValueError):
        PurgeLoop(FakeService(), 0)


def test_loop_runs_immediately_and_stops():
    svc = FakeService()
    loop = PurgeLoop(svc, 3600)
    loop.start()
    assert svc.called.wait(5)
    loop.stop(timeout=5)
    assert svc.calls == 1


def test_settings_database_url_and_interval(monkeypatch):
    monkeypatch.delenv("CAPTURE_DATABASE_URL", raising=False)
    monkeypatch.delenv("CAPTURE_PURGE_INTERVAL_S", raising=False)
    s = Settings.from_env()
    assert s.database_url is None and s.purge_interval_s == 300
    monkeypatch.setenv("CAPTURE_DATABASE_URL", "postgresql://capture@db/statueto")
    monkeypatch.setenv("CAPTURE_PURGE_INTERVAL_S", "30")
    s = Settings.from_env()
    assert s.database_url == "postgresql://capture@db/statueto" and s.purge_interval_s == 30


def test_withdrawal_during_analysis_wins_in_memory(tmp_path):
    clock = Clock()
    holder = {}

    class WithdrawingAnalyzer(ScriptedAnalyzer):
        def analyze(self, frame):
            if self._i == 1:
                holder["svc"].withdraw_consent(holder["asset"])
            return super().analyze(frame)

    svc = CaptureService(
        analyzer_factory=lambda mode: WithdrawingAnalyzer(ALL),
        storage=LocalStorage(tmp_path / "store"), verifier=FictionalOnlyVerifier(),
        demo_consent_mode=True, clock=clock,
    )
    s = svc.create_session("real_creator", "multi_angle_photos", consent=consent(clock))
    holder.update(svc=svc, asset=s.asset_id)
    with pytest.raises(InvalidTransition):
        svc.analyze_photos(s.id, [png_bytes()] * 5)
    assert s.state is SessionState.PURGED and s.selected == {}
    assert raw_files(tmp_path) == []
