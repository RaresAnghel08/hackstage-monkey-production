-- Job table with leases (ADR-0003, design.md §2, ADR capture-0005).
-- One row per pipeline stage and input; workers claim with FOR UPDATE SKIP LOCKED.
-- `payload` holds opaque C3 storage pointers and flags, never pixels; `last_error` holds an
-- exception class name only.

CREATE TABLE identity_private.jobs (
    id                 text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{32}$'),
    capture_session_id text NOT NULL
        REFERENCES identity_private.capture_sessions (id) ON DELETE CASCADE,
    stage              text NOT NULL CHECK (stage IN ('analyze')),
    input_hash         text NOT NULL CHECK (input_hash ~ '^[0-9a-f]{64}$'),
    payload            jsonb NOT NULL,
    state              text NOT NULL CHECK (state IN ('queued', 'running', 'succeeded', 'failed')),
    attempts           integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts       integer NOT NULL CHECK (max_attempts >= 1),
    run_after          timestamptz NOT NULL,
    lease_until        timestamptz,
    last_error         text CHECK (last_error ~ '^[A-Za-z_][A-Za-z0-9_]{0,99}$'),
    created_at         timestamptz NOT NULL,
    updated_at         timestamptz NOT NULL,
    UNIQUE (capture_session_id, stage, input_hash),
    CHECK ((state = 'running') = (lease_until IS NOT NULL))
);
CREATE INDEX jobs_runnable_idx ON identity_private.jobs (run_after, created_at)
    WHERE state IN ('queued', 'running');
