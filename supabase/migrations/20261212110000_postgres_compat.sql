-- Plain Postgres (Neon on Vercel, ADR-0014): provide what the Supabase-shaped migrations expect.
-- On a Supabase database every statement here is a no-op, because these objects already exist.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema if not exists auth;

-- Same column names as Supabase's auth.users for the columns this app uses, so the account
-- foreign keys and the sign-up trigger in 20261212120000_accounts.sql work unchanged.
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  encrypted_password text not null,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
revoke all on schema auth from public;
