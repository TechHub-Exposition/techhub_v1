-- The event's own website (FR-SUB-15, DR-6): `website` joins the keys of events.social_links, so
-- the column now has the same shape as pages.links (20261201040000_pages.sql). Only the CHECK
-- changes: the grants, the re-review on a link change (FR-SUB-8) and the admin revert (FR-ADM-11)
-- from 20261218000000_event_social_links.sql already cover every key of the column.

alter table public.events
  drop constraint events_social_links_check,
  add constraint events_social_links_check check (
    jsonb_typeof(social_links) = 'object'
    and (social_links - array['website', 'linkedin', 'facebook', 'instagram', 'x', 'youtube', 'github']) = '{}'::jsonb
    and private.is_https_url(social_links ->> 'website', 300)
    and private.is_https_url(social_links ->> 'linkedin', 300)
    and private.is_https_url(social_links ->> 'facebook', 300)
    and private.is_https_url(social_links ->> 'instagram', 300)
    and private.is_https_url(social_links ->> 'x', 300)
    and private.is_https_url(social_links ->> 'youtube', 300)
    and private.is_https_url(social_links ->> 'github', 300));

comment on column public.events.social_links is
  'Optional https:// links: {website, linkedin, facebook, instagram, x, youtube, github}. website is the event''s own site.';
