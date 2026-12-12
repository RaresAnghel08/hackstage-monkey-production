# ADR-0011 · Private three-view face reconstruction

Supersedes the simulated model step in ADR-0010 and the handoff in ADR-0009.

The creator studio checks the capture milestone and processes photos locally. MediaPipe runs in still-image mode on all three final inputs. A failed view can be replaced individually. The existing camera convention applies to uploads too (unmirrored, left and right from the subject's perspective).

Each reference is leveled using the fitted roll and cropped around the landmarks with padding. The browser re-encodes the pixels as PNG. It does not invent detail, remove occlusions, or synthesize missing viewpoints. For the estimated mesh, undo each pose, register the nose bridge and normalize forehead-to-chin distance. Use frontal XY and blend depth from all three estimates. Close the eye and mouth openings and project the front texture. Three.js writes a self-contained unlit GLB and reads it back for review. Scale is illustrative. This is an open facial surface, with no identity matching, liveness check or metric calibration.

Draft JPEGs are scoped by creator in session storage until discarded, successfully processed or the tab closes. Completed references and GLB replace one encrypted IndexedDB record per creator per browser. The server derives a creator-specific key from SCAN_VAULT_SECRET after authorization. Keep this secret stable across deployments. Losing it or clearing browser data loses access to saved scans. Local encryption does not protect against a compromised browser or scripts running as that creator.

The accounts service stores only an advisory last-run receipt and audit event. It cannot prove a file is still available on another device. No licensing, public export or publishing decision may rely on that receipt. The files are private working copies. A server-side identity-package and production verification remain separate. Demo mode requires a fictional subject declaration and cannot verify its truth.

The browser path avoids sending source imagery to a reconstruction provider. Revisit calibrated multi-view fitting when measured depth or complete head coverage is required. The Playwright fixtures are three rendered projections of the fictional face-08 portrait. They exercise the pipeline, not physical accuracy.
