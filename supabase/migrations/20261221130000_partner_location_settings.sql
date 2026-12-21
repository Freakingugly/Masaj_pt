alter table public.partner_profiles
  add column if not exists location_settings jsonb not null default '{}'::jsonb;

comment on column public.partner_profiles.location_settings is
  'Structured partner location used by regional and settlement directory filters; shape mirrors specialist location_settings.base.';
