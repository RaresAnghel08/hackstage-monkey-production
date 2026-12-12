"""Background purge (pipeline stage S10, architecture.md §9, ADR capture-0004).

Consent expiry, the raw-frame review window and abandoned sessions are enforced by
`CaptureService.purge`, which this thread runs on a fixed interval. With Postgres the data
outlives the process, so the purge must run even when nobody calls the API.
"""

import logging
import threading

from capture.service import CaptureService

log = logging.getLogger(__name__)


class PurgeLoop:
    def __init__(self, service: CaptureService, interval_s: float) -> None:
        if interval_s <= 0:
            raise ValueError("interval_s must be positive")
        self._service = service
        self._interval = interval_s
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def run_once(self) -> int:
        """Purge now; returns how many sessions were purged. Never raises."""
        try:
            purged = self._service.purge()
        except Exception:
            log.exception("purge failed; retrying in %.0f s", self._interval)
            return 0
        if purged:
            log.info("purged %d capture session(s)", len(purged))  # ids only, no personal data
        return len(purged)

    def start(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._loop, name="capture-purge", daemon=True)
        self._thread.start()

    def stop(self, timeout: float = 10.0) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout)
            self._thread = None

    def _loop(self) -> None:
        while True:
            self.run_once()
            if self._stop.wait(self._interval):
                return
