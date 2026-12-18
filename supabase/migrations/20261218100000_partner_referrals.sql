-- Partner referral tracking. No rewards or payouts are enabled by this migration.
create table if not exists public.partner_referral_codes (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  code text not null unique check (code ~ '^[a-f0-9]{12,24}$'),
  is_active boolean not null default true,
  created_by_user_id uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (partner_profile_id, id)
);
create unique index if not exists partner_referral_codes_one_active_per_profile
  on public.partner_referral_codes(partner_profile_id) where is_active = true;
create table if not exists public.partner_referral_clicks (
  id uuid primary key default gen_random_uuid(),
  referral_code_id uuid not null references public.partner_referral_codes(id) on delete cascade,
  visitor_hash text not null check (visitor_hash ~ '^[a-f0-9]{64}$'),
  clicked_at timestamptz not null default now(),
  converted_user_id uuid unique references public.users(id) on delete set null,
  converted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (referral_code_id, visitor_hash),
  constraint partner_referral_conversion_pair check ((converted_user_id is null and converted_at is null) or (converted_user_id is not null and converted_at is not null))
);
create index if not exists partner_referral_clicks_code_clicked_idx on public.partner_referral_clicks(referral_code_id, clicked_at desc);
create index if not exists partner_referral_clicks_converted_idx on public.partner_referral_clicks(converted_user_id) where converted_user_id is not null;
insert into public.partner_referral_codes(partner_profile_id, code)
select p.id, encode(gen_random_bytes(8), 'hex') from public.partner_profiles p
where p.status = 'approved' and not exists (select 1 from public.partner_referral_codes c where c.partner_profile_id = p.id and c.is_active)
on conflict do nothing;
alter table public.partner_referral_codes enable row level security;
alter table public.partner_referral_clicks enable row level security;
revoke all on table public.partner_referral_codes, public.partner_referral_clicks from anon, authenticated;
grant all on table public.partner_referral_codes, public.partner_referral_clicks to service_role;
