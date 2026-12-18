-- Partner-owned specialist teams with explicit specialist consent.
alter table public.partner_members
  add column if not exists membership_source text not null default 'invitation'
  check (membership_source in ('invitation','specialist_team','admin'));

create table if not exists public.partner_team_specialists (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  specialist_id uuid not null references public.specialists(id) on delete restrict,
  invited_by_user_id uuid not null references public.users(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending','active','declined','removed')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (partner_profile_id, specialist_id)
);
create index if not exists partner_team_specialists_profile_status_idx
  on public.partner_team_specialists(partner_profile_id,status,created_at);
create index if not exists partner_team_specialists_specialist_status_idx
  on public.partner_team_specialists(specialist_id,status,created_at);
create unique index if not exists partner_team_specialists_one_active_salon_idx
  on public.partner_team_specialists(specialist_id)
  where status='active';

alter table public.partner_team_specialists enable row level security;
revoke all on table public.partner_team_specialists from anon, authenticated;
grant all on table public.partner_team_specialists to service_role;
