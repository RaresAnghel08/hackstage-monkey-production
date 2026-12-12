-- Demo model asset status on the creator profile (ADR-0010). Additive.
-- Written by the web app only while GENERATION_PROVIDER=mock; the capture service owns it once generation is real.

alter table accounts.creator_profile
  add column model_status text not null default 'none' check (model_status in ('none', 'ready')),
  add column model_ready_at timestamptz;

grant update (model_status, model_ready_at) on accounts.creator_profile to web_app;
