alter table public.users
  add column if not exists phone_verified_at timestamptz;

comment on column public.users.phone_verified_at is
  'Timestamp when the user shared their own Telegram contact and the phone number was verified. A phone entered during booking is not verified.';
