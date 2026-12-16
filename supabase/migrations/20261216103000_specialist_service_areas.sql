alter table public.specialists add column if not exists location_settings jsonb not null default '{}'::jsonb;
comment on column public.specialists.location_settings is 'Specialist base work location, studio/visit modes, travel radius, additional and excluded settlements, and travel fee terms.';
