alter table public.partner_profiles
  add column if not exists logo_url text
  check (logo_url is null or logo_url ~* '^https?://');
