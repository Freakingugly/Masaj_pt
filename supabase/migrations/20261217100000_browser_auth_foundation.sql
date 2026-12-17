-- Browser authentication foundation.
-- This migration is additive and preserves every existing Telegram user/profile.
-- It does NOT enable browser login until the API and UI authentication paths are deployed.

alter table public.users
  alter column telegram_id drop not null;

alter table public.users
  add column if not exists auth_user_id uuid unique
    references auth.users(id) on delete set null,
  add column if not exists email text,
  add column if not exists email_verified_at timestamptz;

create unique index if not exists users_email_lower_unique_idx
  on public.users (lower(email))
  where email is not null;

comment on column public.users.auth_user_id is
  'Supabase Auth identity linked to this application profile; linking must be performed by a verified server-side flow.';
comment on column public.users.email is
  'Verified email address for browser sign-in; do not trust client-supplied values.';
comment on column public.users.email_verified_at is
  'Timestamp when Supabase Auth confirmed the email address.';
