-- Pull feed over the outbox (ADR capture-0005, architecture.md §7.2).
-- `txid` lets the feed hide rows whose transaction might still be overtaken by an
-- earlier `seq` that has not committed yet (see PostgresOutbox.after).

ALTER TABLE identity_private.outbox
    ADD COLUMN txid xid8 NOT NULL DEFAULT pg_current_xact_id();
