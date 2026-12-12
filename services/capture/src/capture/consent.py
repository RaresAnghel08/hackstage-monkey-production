"""Recorded consent for the Hackstage demo scan of a real person (ADR capture-0004).

A real face is processed only in DEMO_CONSENT_MODE, only for a person who accepted the exact
statement below on the device, and only after the organizers confirmed the Article 9.2
exception (`organizer_exception_ref`). Everything is erased when consent is withdrawn or
expires, whichever comes first.
"""

import hashlib
from dataclasses import dataclass
from datetime import datetime, timedelta

from capture.ids import new_id

STATEMENT_VERSION = "hackstage-demo-consent/v2"  # v2: product renamed to Statueto (ADR-0006)
STATEMENT_TEXT = (
    "Accept ca Statueto să-mi înregistreze fața acum, la Hackstage, ca să creeze "
    "imagini de referință și un preview privat, să genereze imagini AI cu mine doar pentru "
    "acest demo și să le arate pe ecran în timpul prezentării. Pentru generare, o singură "
    "imagine de referință este trimisă furnizorului de generare (Higgsfield). Imaginile "
    "generate sunt etichetate ca AI. Nu sunt folosite comercial, nu sunt vândute și nu sunt "
    "folosite pentru antrenarea vreunui model. Pot retrage acordul oricând, iar atunci totul "
    "se șterge imediat. Altfel, totul se șterge automat la expirarea acordului."
)
STATEMENT_SHA256 = hashlib.sha256(STATEMENT_TEXT.encode("utf-8")).hexdigest()
REQUIRED_SCOPES = frozenset({"capture", "private_preview", "demo_generation", "stage_display"})
DEFAULT_TTL = timedelta(hours=24)
MAX_TTL = timedelta(hours=72)


class ConsentError(Exception):
    """Consent is missing, invalid, expired or withdrawn."""


@dataclass
class ConsentRecord:
    consent_id: str
    subject_label: str  # a pseudonym such as "Jurat 1"; no legal name needed
    statement_version: str
    statement_sha256: str
    scopes: frozenset[str]
    organizer_exception_ref: str
    granted_at: datetime
    expires_at: datetime
    withdrawn_at: datetime | None = None

    def check(self, now: datetime) -> None:
        if self.withdrawn_at is not None:
            raise ConsentError("consent was withdrawn")
        if now >= self.expires_at:
            raise ConsentError("consent has expired")

    def is_active(self, now: datetime) -> bool:
        try:
            self.check(now)
        except ConsentError:
            return False
        return True


def record_consent(
    *,
    subject_label: str,
    statement_version: str,
    accepted: bool,
    scopes: set[str] | frozenset[str],
    organizer_exception_ref: str,
    now: datetime,
    expires_at: datetime | None = None,
) -> ConsentRecord:
    """Validate what the person accepted on the device and return the record."""
    if not accepted:
        raise ConsentError("the statement was not accepted")
    if statement_version != STATEMENT_VERSION:
        raise ConsentError(f"statement version must be {STATEMENT_VERSION}")
    missing = REQUIRED_SCOPES - set(scopes)
    if missing:
        raise ConsentError(f"missing consent scopes: {sorted(missing)}")
    label = subject_label.strip()
    if not label or len(label) > 40:
        raise ConsentError("subject_label must be 1-40 characters")
    if not organizer_exception_ref.strip():
        raise ConsentError("organizer_exception_ref is required (Hackstage Article 9.2)")
    expiry = expires_at or now + DEFAULT_TTL
    if expiry <= now or expiry - now > MAX_TTL:
        raise ConsentError("expires_at must be in the future and at most 72 hours away")
    return ConsentRecord(
        consent_id=new_id("cns"),
        subject_label=label,
        statement_version=statement_version,
        statement_sha256=STATEMENT_SHA256,
        scopes=frozenset(scopes),
        organizer_exception_ref=organizer_exception_ref.strip(),
        granted_at=now,
        expires_at=expiry,
    )
