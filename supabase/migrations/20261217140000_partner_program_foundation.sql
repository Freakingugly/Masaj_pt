-- Partner program foundation: additive schema only.
-- All reads/writes are routed through the authenticated Edge Function (service_role).
-- No existing user roles, specialist rows, appointments, or public catalog rows are changed.

create table if not exists public.partner_profiles (
  id uuid primary key default gen_random_uuid(),
  partner_type text not null check (partner_type in ('specialist', 'salon_spa_studio', 'brand_supplier', 'training_center')),
  owner_user_id uuid not null references public.users(id) on delete restrict,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 160),
  description text,
  phone text,
  phone_normalized text,
  email text,
  email_normalized text,
  website text,
  location text,
  public_slug text,
  status text not null default 'draft' check (status in ('draft', 'pending', 'reviewing', 'needs_info', 'approved', 'rejected', 'suspended')),
  is_public boolean not null default false,
  public_consent_at timestamptz,
  approved_at timestamptz,
  approved_by_user_id uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint partner_profiles_public_requires_consent
    check (not is_public or (public_consent_at is not null and status = 'approved'))
);

create unique index if not exists partner_profiles_public_slug_unique
  on public.partner_profiles (lower(public_slug)) where public_slug is not null;
create index if not exists partner_profiles_owner_idx
  on public.partner_profiles (owner_user_id, created_at desc);
create index if not exists partner_profiles_public_catalog_idx
  on public.partner_profiles (partner_type, display_name)
  where status = 'approved' and is_public = true;

create table if not exists public.partner_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_user_id uuid not null references public.users(id) on delete restrict,
  partner_profile_id uuid references public.partner_profiles(id) on delete set null,
  partner_type text not null check (partner_type in ('specialist', 'salon_spa_studio', 'brand_supplier', 'training_center')),
  applicant_name text not null check (char_length(btrim(applicant_name)) between 2 and 160),
  email text not null,
  email_normalized text not null,
  phone text not null,
  phone_normalized text not null,
  submitted_data jsonb not null default '{}'::jsonb check (jsonb_typeof(submitted_data) = 'object'),
  status text not null default 'new' check (status in ('new', 'reviewing', 'needs_info', 'approved', 'rejected', 'suspended')),
  admin_note text,
  reviewed_by_user_id uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists partner_applications_one_open_per_user
  on public.partner_applications (applicant_user_id)
  where status in ('new', 'reviewing', 'needs_info');
create index if not exists partner_applications_queue_idx
  on public.partner_applications (status, created_at);
create index if not exists partner_applications_email_idx
  on public.partner_applications (email_normalized);
create index if not exists partner_applications_phone_idx
  on public.partner_applications (phone_normalized);

create table if not exists public.partner_members (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete restrict,
  member_role text not null default 'member' check (member_role in ('owner', 'manager', 'member')),
  status text not null default 'active' check (status in ('invited', 'active', 'left', 'removed')),
  invited_by_user_id uuid references public.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (partner_profile_id, user_id)
);
create index if not exists partner_members_user_idx
  on public.partner_members (user_id, status);
create index if not exists partner_members_profile_idx
  on public.partner_members (partner_profile_id, status);

create table if not exists public.partner_invitations (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  invited_by_user_id uuid not null references public.users(id) on delete restrict,
  invite_method text not null check (invite_method in ('telegram', 'email', 'phone', 'link')),
  target_telegram_id bigint,
  target_email_normalized text,
  target_phone_normalized text,
  token_hash text unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  expires_at timestamptz not null,
  accepted_by_user_id uuid references public.users(id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint partner_invitation_target_matches_method check (
    (invite_method = 'telegram' and target_telegram_id is not null and target_email_normalized is null and target_phone_normalized is null and token_hash is null)
    or (invite_method = 'email' and target_telegram_id is null and target_email_normalized is not null and target_phone_normalized is null and token_hash is null)
    or (invite_method = 'phone' and target_telegram_id is null and target_email_normalized is null and target_phone_normalized is not null and token_hash is null)
    or (invite_method = 'link' and target_telegram_id is null and target_email_normalized is null and target_phone_normalized is null and token_hash is not null)
  )
);
create index if not exists partner_invitations_profile_status_idx
  on public.partner_invitations (partner_profile_id, status, expires_at);
create unique index if not exists partner_invitations_pending_telegram_unique
  on public.partner_invitations (partner_profile_id, target_telegram_id)
  where status = 'pending' and invite_method = 'telegram';
create unique index if not exists partner_invitations_pending_email_unique
  on public.partner_invitations (partner_profile_id, target_email_normalized)
  where status = 'pending' and invite_method = 'email';
create unique index if not exists partner_invitations_pending_phone_unique
  on public.partner_invitations (partner_profile_id, target_phone_normalized)
  where status = 'pending' and invite_method = 'phone';

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.users(id) on delete cascade,
  notification_type text not null,
  title text not null check (char_length(btrim(title)) between 1 and 180),
  body text,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_notifications_recipient_created_idx
  on public.user_notifications (recipient_user_id, created_at desc);
create index if not exists user_notifications_unread_idx
  on public.user_notifications (recipient_user_id, created_at desc)
  where read_at is null;

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.user_notifications(id) on delete cascade,
  channel text not null check (channel in ('in_app', 'email', 'telegram')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  provider_message_id text,
  error_message text,
  attempted_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (notification_id, channel)
);
create index if not exists notification_deliveries_status_idx
  on public.notification_deliveries (status, attempted_at);

-- Browser-authenticated actors need a durable user reference in the existing audit trail.
alter table public.audit_logs
  add column if not exists actor_user_id uuid references public.users(id) on delete set null;
create index if not exists audit_logs_actor_user_created_idx
  on public.audit_logs (actor_user_id, created_at desc)
  where actor_user_id is not null;

-- The API uses the Supabase service role and performs authorization on every route.
-- Keep direct client access closed; RLS is defense in depth for future clients.
alter table public.partner_profiles enable row level security;
alter table public.partner_applications enable row level security;
alter table public.partner_members enable row level security;
alter table public.partner_invitations enable row level security;
alter table public.user_notifications enable row level security;
alter table public.notification_deliveries enable row level security;

revoke all on table public.partner_profiles, public.partner_applications, public.partner_members,
  public.partner_invitations, public.user_notifications, public.notification_deliveries
  from anon, authenticated;
grant all on table public.partner_profiles, public.partner_applications, public.partner_members,
  public.partner_invitations, public.user_notifications, public.notification_deliveries
  to service_role;
