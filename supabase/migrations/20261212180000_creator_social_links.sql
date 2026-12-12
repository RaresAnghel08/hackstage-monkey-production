-- Socials replace the single "Instagram or TikTok handle" (ADR-0010 profile fields).
-- The creator pastes any number of links; the app detects each platform (apps/web/src/lib/socials.ts).
-- Shape: [{"platform": "instagram", "url": "https://instagram.com/name", "handle": "name"}]. Context only, never a ranking input.

alter table accounts.creator_profile
  add column social_links jsonb not null default '[]'::jsonb
    check (jsonb_typeof(social_links) = 'array' and jsonb_array_length(social_links) <= 20);

-- The old field held a bare handle without a platform, so it cannot be converted to a link.
alter table accounts.creator_profile drop column social_handle;

grant update (social_links) on accounts.creator_profile to web_app;
