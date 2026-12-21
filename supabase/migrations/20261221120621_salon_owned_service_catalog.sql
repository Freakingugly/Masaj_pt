create table if not exists public.partner_salon_services (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  service_id uuid not null unique references public.services(id) on delete restrict,
  created_by_user_id uuid references public.users(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint partner_salon_services_profile_service_unique unique (partner_profile_id, service_id)
);

create table if not exists public.partner_salon_service_specialists (
  partner_profile_id uuid not null,
  service_id uuid not null,
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  custom_price numeric(10,2),
  custom_duration_minutes integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (partner_profile_id, service_id, specialist_id),
  constraint partner_salon_service_specialists_parent_fk
    foreign key (partner_profile_id, service_id)
    references public.partner_salon_services(partner_profile_id, service_id)
    on delete cascade,
  constraint partner_salon_service_specialists_price_check
    check (custom_price is null or (custom_price >= 0 and custom_price <= 1000000)),
  constraint partner_salon_service_specialists_duration_check
    check (custom_duration_minutes is null or (custom_duration_minutes between 5 and 480))
);

create index if not exists partner_salon_services_profile_active_idx
  on public.partner_salon_services(partner_profile_id, is_active);
create index if not exists partner_salon_service_specialists_specialist_idx
  on public.partner_salon_service_specialists(specialist_id, is_active);
create index if not exists partner_salon_service_specialists_profile_service_idx
  on public.partner_salon_service_specialists(partner_profile_id, service_id, is_active);

alter table public.partner_salon_services enable row level security;
alter table public.partner_salon_service_specialists enable row level security;
revoke all on public.partner_salon_services from anon, authenticated;
revoke all on public.partner_salon_service_specialists from anon, authenticated;
