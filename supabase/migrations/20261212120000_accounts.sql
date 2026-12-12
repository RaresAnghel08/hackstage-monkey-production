-- Accounts, identity_private and audit schemas (ADR-0008, ADR-0004).
-- Supabase Auth owns auth.users. We never edit it; sign-up copies a validated account type out of it.

create schema if not exists accounts;
create schema if not exists identity_private;
create schema if not exists audit;

-- Nothing here is exposed through the Data API: these schemas are not in api.schemas.
revoke all on schema accounts, identity_private, audit from public, anon, authenticated;

-- --- tables -----------------------------------------------------------------

create table accounts.account (
  id uuid primary key references auth.users (id) on delete cascade,
  account_type text not null check (account_type in ('creator', 'brand')),
  created_at timestamptz not null default now()
);

create table accounts.creator_profile (
  id text primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  display_name text,
  city text,
  country_code text,
  adult_confirmed_at timestamptz,
  verification_status text not null default 'not_started',
  listing_status text not null default 'none',
  payout_status text not null default 'none',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table accounts.creator_consent (
  id text primary key,
  creator_id text not null references accounts.creator_profile (id) on delete cascade,
  consent_version text not null,
  owns_likeness boolean not null,
  permission_to_submit boolean not null,
  granted_at timestamptz not null default now()
);

create table accounts.brand_workspace (
  id text primary key,
  name text not null,
  cui text,
  end_client text,
  country_code text,
  representative_status text not null default 'not_started',
  representative_name text,
  reviewer_member_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table accounts.brand_member (
  id text primary key,
  workspace_id text not null references accounts.brand_workspace (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'reviewer', 'member')),
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table identity_private.identity_check (
  id text primary key,
  subject_id text not null,
  kind text not null check (kind in ('creator_identity', 'brand_representative')),
  status text not null check (status in ('pending', 'passed', 'failed')),
  provider_ref text,
  simulated boolean not null default true,
  attempts integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table audit.log (
  id text primary key,
  at timestamptz not null default now(),
  actor_user_id text,
  event text not null,
  subject_id text,
  detail text
);

-- --- sign-up: the account type is validated here, never trusted from the browser later ---

create function accounts.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t text := new.raw_user_meta_data ->> 'account_type';
begin
  if t is null or t not in ('creator', 'brand') then
    raise exception 'account_type must be creator or brand';
  end if;
  insert into accounts.account (id, account_type) values (new.id, t);
  return new;
end $$;
revoke all on function accounts.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function accounts.handle_new_user();

-- --- roles (login passwords are set per environment by scripts/set-role-passwords.sh) ---

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'web_app') then create role web_app nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'identity_svc') then create role identity_svc nologin; end if;
end $$;

grant usage on schema accounts, audit to web_app;
grant select on accounts.account to web_app;
grant select, insert on accounts.creator_profile, accounts.brand_workspace, accounts.brand_member to web_app;
grant select, insert on accounts.creator_consent to web_app;            -- consent is append-only
grant update (display_name, city, country_code, adult_confirmed_at, updated_at) on accounts.creator_profile to web_app;
grant update (name, cui, end_client, country_code, representative_name, reviewer_member_id, updated_at) on accounts.brand_workspace to web_app;
grant insert on audit.log to web_app;                                    -- no select: web cannot read the audit trail

grant usage on schema accounts, identity_private, audit to identity_svc;
grant select, insert, update on identity_private.identity_check to identity_svc;
grant select on accounts.creator_profile, accounts.brand_workspace to identity_svc;
grant update (verification_status, updated_at) on accounts.creator_profile to identity_svc;
grant update (representative_status, updated_at) on accounts.brand_workspace to identity_svc;
grant insert on audit.log to identity_svc;

-- web_app can insert profile rows, but never start them in a verified state.
create function accounts.force_default_status() returns trigger language plpgsql as $$
begin
  if current_user = 'web_app' then
    if tg_table_name = 'creator_profile' then
      new.verification_status := 'not_started'; new.listing_status := 'none'; new.payout_status := 'none';
    else
      new.representative_status := 'not_started';
    end if;
  end if;
  return new;
end $$;
create trigger creator_profile_default_status before insert on accounts.creator_profile
  for each row execute function accounts.force_default_status();
create trigger brand_workspace_default_status before insert on accounts.brand_workspace
  for each row execute function accounts.force_default_status();

-- --- audit is insert-only for every role, owner included (I-12) ---

create function audit.deny_change() returns trigger language plpgsql as $$
begin raise exception 'audit.log is insert-only'; end $$;
create trigger audit_log_insert_only before update or delete on audit.log
  for each row execute function audit.deny_change();
create trigger audit_log_no_truncate before truncate on audit.log
  for each statement execute function audit.deny_change();
