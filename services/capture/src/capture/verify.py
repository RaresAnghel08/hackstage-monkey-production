"""Identity consistency check (pipeline stage S5, design.md §3.4).

Production needs a verifier that compares every reference with the liveness-verified selfie
(for example a vetted provider's face-compare API). Until one is configured, real-creator
packages cannot be built: the default verifier only accepts fictional and synthetic identities.
"""

from dataclasses import dataclass
from typing import Protocol

import numpy as np
from numpy.typing import NDArray

from capture.domain import Angle


@dataclass(frozen=True)
class ConsistencyResult:
    passed: bool
    reason: str | None = None


class IdentityVerifier(Protocol):
    def verify(
        self, identity_kind: str, references: dict[Angle, NDArray[np.uint8]]
    ) -> ConsistencyResult: ...


class FictionalOnlyVerifier:
    """Passes fictional/synthetic identities without biometric processing; blocks real ones."""

    def verify(
        self, identity_kind: str, references: dict[Angle, NDArray[np.uint8]]
    ) -> ConsistencyResult:
        if identity_kind in {"fictional", "synthetic"}:
            return ConsistencyResult(passed=True)
        return ConsistencyResult(
            passed=False,
            reason="no identity verifier configured: real-creator packages are blocked",
        )
