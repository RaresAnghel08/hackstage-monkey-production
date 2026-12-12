-- Optional profile fields for creator and brand profile pages (ADR-0010). Additive and nullable.

alter table accounts.creator_profile
  add column bio text check (char_length(bio) <= 280),
  add column languages text check (char_length(languages) <= 120),     -- comma-separated ISO 639-1 codes
  add column social_handle text check (char_length(social_handle) <= 80); -- optional commercial signal, never a ranking input

alter table accounts.brand_workspace
  add column website text check (char_length(website) <= 200),
  add column industry text check (char_length(industry) <= 60),
  add column team_size text check (team_size in ('1', '2-10', '11-50', '51+')),
  add column intended_generators text check (char_length(intended_generators) <= 200), -- comma-separated ids from a fixed list
  add column billing_email text check (char_length(billing_email) <= 200);

grant update (bio, languages, social_handle) on accounts.creator_profile to web_app;
grant update (website, industry, team_size, intended_generators, billing_email) on accounts.brand_workspace to web_app;
