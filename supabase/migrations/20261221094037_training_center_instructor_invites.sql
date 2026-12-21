alter table public.training_center_instructors
  add column if not exists phone text null,
  add column if not exists phone_normalized text null,
  add column if not exists invite_token_hash text null unique,
  add column if not exists invite_status text not null default 'not_sent'
    check (invite_status in ('not_sent','pending','accepted','expired','revoked')),
  add column if not exists invite_expires_at timestamptz null;
create index if not exists training_center_instructors_user_idx on public.training_center_instructors(user_id) where user_id is not null;
create index if not exists training_center_instructors_phone_idx on public.training_center_instructors(phone_normalized) where phone_normalized is not null;
