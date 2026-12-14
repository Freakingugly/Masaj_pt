alter table public.specialists
  add column if not exists credentials jsonb not null default '[]'::jsonb;

comment on column public.specialists.credentials is
  'Optional list of specialist certificates, diplomas and professional credentials displayed on the public specialist profile.';
