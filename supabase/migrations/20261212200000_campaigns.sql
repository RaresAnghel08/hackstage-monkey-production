create schema if not exists licensing;
create schema if not exists marketplace;
create table marketplace.listing (
 id text primary key, creator_id text not null references accounts.creator_profile(id) on delete cascade,
 name text not null, portrait text not null, fingerprint text not null,
 fee integer not null check(fee >= 0), channel text not null, territory text not null,
 active boolean not null default true, created_at timestamptz not null default now()
);
create unique index one_live_listing on marketplace.listing(creator_id) where active;
create table licensing.campaign (
 id text primary key, listing_id text not null references marketplace.listing(id) on delete cascade,
 workspace_id text not null references accounts.brand_workspace(id) on delete cascade,
 terms jsonb not null, status text not null default 'pending' check(status in ('pending','accepted','declined','suspended','cancelled')),
 reason text, created_at timestamptz not null default now(), decided_at timestamptz, suspended_at timestamptz
);
create index campaign_listing on licensing.campaign(listing_id);
create index campaign_brand on licensing.campaign(workspace_id);
create table licensing.creative (
 id text primary key, campaign_id text not null references licensing.campaign(id) on delete cascade,
 kind text not null check(kind in ('image','video')), prompt text not null,
 status text not null check(status in ('processing','failed','draft','submitted','approved','rejected')),
 media text, fingerprint text, reason text, created_at timestamptz not null default now(), reviewed_at timestamptz
);
create index campaign_gallery on licensing.creative(campaign_id);
create unique index one_render on licensing.creative(campaign_id) where status='processing';
create table licensing.report (
 id text primary key, creative_id text not null references licensing.creative(id) on delete cascade,
 reason text not null, created_at timestamptz not null default now()
);
revoke all on schema licensing,marketplace from public,anon,authenticated;
grant usage on schema licensing,marketplace to web_app;
grant select,insert on marketplace.listing,licensing.campaign,licensing.creative,licensing.report to web_app;
grant update(active) on marketplace.listing to web_app;
grant update(status,reason,decided_at,suspended_at) on licensing.campaign to web_app;
grant update(status,media,fingerprint,reason,reviewed_at) on licensing.creative to web_app;
grant update(listing_status) on accounts.creator_profile to web_app;
