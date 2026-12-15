-- Specialist self-service profile documents
alter table public.specialists
  add column if not exists credentials_media jsonb not null default '[]'::jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'specialist-assets',
  'specialist-assets',
  true,
  52428800,
  array['image/jpeg','image/png','image/webp','application/pdf']
)
on conflict (id) do update
set public = true,
    file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'];
