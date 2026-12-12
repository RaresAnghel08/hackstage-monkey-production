-- App-managed sign-in (ADR-0014). Sessions are opaque random tokens in an httpOnly cookie;
-- the database keeps only their SHA-256, so a leaked table cannot be replayed as a cookie.

create schema if not exists app_auth;
revoke all on schema app_auth from public, anon, authenticated;

create table app_auth.session (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index session_user_idx on app_auth.session (user_id);

-- auth_svc: the only app role that can read password hashes and sessions (sign-up, sign-in).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'auth_svc') then create role auth_svc nologin; end if;
end $$;
grant usage on schema auth, app_auth to auth_svc;
-- On a Supabase database auth.users belongs to Supabase Auth and these grants may be refused;
-- that setup keeps using Supabase's own sign-in, so skip them there.
do $$ begin
  grant select (id, email, encrypted_password, email_confirmed_at) on auth.users to auth_svc;
  grant insert (email, encrypted_password, raw_user_meta_data, email_confirmed_at) on auth.users to auth_svc;
exception when insufficient_privilege then
  raise notice 'auth.users is not ours (Supabase): skipping auth_svc grants';
end $$;
grant select, insert, delete on app_auth.session to auth_svc;
