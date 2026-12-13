-- ADR 0015: each creative can target one social platform and carries its planned post copy.
-- Additive: existing rows keep null (a square draft with no platform).
alter table licensing.creative
  add column if not exists platform text,
  add column if not exists post jsonb;
-- web_app already holds table-level select and insert on licensing.creative, which covers new columns.
