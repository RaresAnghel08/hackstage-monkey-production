-- Capture service tables (architecture.md §5, §9; ADR-0003, ADR-0004, ADR capture-0005).
-- Everything lives in `identity_private`, readable only by the capture service's role.
-- Other modules read packages through the capture HTTP API and events through the relay.

CREATE SCHEMA IF NOT EXISTS identity_private;

-- C3: recorded consent for the Hackstage demo scan (ADR capture-0004).
CREATE TABLE identity_private.consents (
    consent_id              text PRIMARY KEY CHECK (consent_id ~ '^cns_[0-9A-HJKMNP-TV-Z]{26}$'),
    subject_label           text NOT NULL CHECK (length(subject_label) BETWEEN 1 AND 40),
    statement_version       text NOT NULL,
    statement_sha256        text NOT NULL,
    scopes                  text[] NOT NULL,
    organizer_exception_ref text NOT NULL,
    granted_at              timestamptz NOT NULL,
    expires_at              timestamptz NOT NULL CHECK (expires_at > granted_at),
    withdrawn_at            timestamptz
);

-- C3: capture sessions. `report` holds measured numbers and reasons only, never pixels.
CREATE TABLE identity_private.capture_sessions (
    id              text PRIMARY KEY CHECK (id ~ '^cap_[0-9A-HJKMNP-TV-Z]{26}$'),
    asset_id        text NOT NULL CHECK (asset_id ~ '^ast_[0-9A-HJKMNP-TV-Z]{26}$'),
    identity_kind   text NOT NULL CHECK (identity_kind IN ('real_creator', 'fictional', 'synthetic')),
    source          text NOT NULL CHECK (source IN ('guided_video', 'multi_angle_photos', 'generated')),
    state           text NOT NULL CHECK (state IN ('created', 'analyzing', 'needs_retake',
                                                   'ready_for_review', 'packaged', 'purged')),
    attempts        integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    report          jsonb,
    package_version integer CHECK (package_version >= 1),
    packaged_at     timestamptz,
    purge_reason    text,
    consent_id      text REFERENCES identity_private.consents (consent_id),
    created_at      timestamptz NOT NULL,
    updated_at      timestamptz NOT NULL
);
CREATE INDEX capture_sessions_asset_idx ON identity_private.capture_sessions (asset_id);
CREATE INDEX capture_sessions_live_idx ON identity_private.capture_sessions (updated_at)
    WHERE state <> 'purged';

-- C3 pointers: the best frame per angle (the pixels stay in the raw-captures bucket).
CREATE TABLE identity_private.selected_frames (
    capture_session_id text NOT NULL
        REFERENCES identity_private.capture_sessions (id) ON DELETE CASCADE,
    angle              text NOT NULL CHECK (angle IN ('front', 'three_quarter_left',
                                                      'three_quarter_right', 'profile_left',
                                                      'profile_right')),
    frame              jsonb NOT NULL,
    PRIMARY KEY (capture_session_id, angle)
);

-- C2: immutable identity package cores (I-4). Bindings live in the two tables after it.
CREATE TABLE identity_private.package_versions (
    asset_id     text NOT NULL CHECK (asset_id ~ '^ast_[0-9A-HJKMNP-TV-Z]{26}$'),
    version      integer NOT NULL CHECK (version >= 1),
    content_hash text NOT NULL CHECK (content_hash ~ '^sha256:[0-9a-f]{64}$'),
    core         jsonb NOT NULL,
    inserted_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (asset_id, version),
    CHECK (core ->> 'asset_id' = asset_id),
    CHECK ((core ->> 'version')::integer = version),
    CHECK (core ->> 'content_hash' = content_hash),
    CHECK (NOT core ? 'permitted_uses_ref' AND NOT core ? 'provider_handles')
);

CREATE FUNCTION identity_private.package_versions_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'identity package versions are immutable (I-4)'
            USING ERRCODE = 'check_violation';
    END IF;
    -- Serialize version numbering per asset for the rest of the transaction.
    PERFORM pg_advisory_xact_lock(hashtextextended('identity_private.package_versions:' || NEW.asset_id, 0));
    IF NEW.version <> COALESCE(
        (SELECT max(version) FROM identity_private.package_versions WHERE asset_id = NEW.asset_id),
        0) + 1 THEN
        RAISE EXCEPTION 'package version % for % is not the next version', NEW.version, NEW.asset_id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER package_versions_guard
    BEFORE INSERT OR UPDATE ON identity_private.package_versions
    FOR EACH ROW EXECUTE FUNCTION identity_private.package_versions_guard();

-- Binding: the listing whose terms apply, one per asset (architecture.md §7.1).
CREATE TABLE identity_private.listing_bindings (
    asset_id   text PRIMARY KEY,
    listing_id text NOT NULL CHECK (listing_id ~ '^lst_[0-9A-HJKMNP-TV-Z]{26}$'),
    bound_at   timestamptz NOT NULL DEFAULT now()
);

-- Binding: provider handles per version, an integration detail and never the source of truth.
CREATE TABLE identity_private.provider_handles (
    asset_id text NOT NULL,
    version  integer NOT NULL,
    provider text NOT NULL,
    handle   text NOT NULL,
    bound_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (asset_id, version, provider),
    FOREIGN KEY (asset_id, version)
        REFERENCES identity_private.package_versions (asset_id, version) ON DELETE CASCADE
);

-- Transactional outbox (ADR-0003). Payloads hold ids and hashes only.
CREATE TABLE identity_private.outbox (
    seq          bigserial PRIMARY KEY,
    event_id     text NOT NULL UNIQUE,
    type         text NOT NULL,
    occurred_at  timestamptz NOT NULL,
    payload      jsonb NOT NULL,
    delivered_at timestamptz,
    attempts     integer NOT NULL DEFAULT 0,
    last_error   text
);
CREATE INDEX outbox_pending_idx ON identity_private.outbox (seq) WHERE delivered_at IS NULL;
