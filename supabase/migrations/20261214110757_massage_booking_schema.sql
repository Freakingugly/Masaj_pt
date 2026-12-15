create extension if not exists btree_gist with schema extensions;

-- 1. users
create table public.users (
  id uuid primary key default gen_random_uuid(),
  telegram_id bigint not null unique,
  username text,
  full_name text,
  phone text,
  role text not null default 'patient' check (role in ('patient','specialist','moderator','admin')),
  created_at timestamptz not null default now()
);

-- 2. specialists
create table public.specialists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  display_name text not null,
  bio text,
  experience_years int check (experience_years is null or experience_years >= 0),
  photo_url text,
  is_active boolean not null default true,
  slot_step_minutes int not null default 30 check (slot_step_minutes between 5 and 240)
);

-- 3. services
create table public.services (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  duration_minutes int not null check (duration_minutes > 0),
  price numeric(10,2) not null check (price >= 0),
  is_active boolean not null default true
);

-- 4. specialist_services (many-to-many)
create table public.specialist_services (
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  primary key (specialist_id, service_id)
);

-- 5. work_schedules (day_of_week: 0 = Sunday ... 6 = Saturday, like JS getDay())
create table public.work_schedules (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  day_of_week int not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  is_working boolean not null default true,
  check (end_time > start_time),
  unique (specialist_id, day_of_week)
);

-- 6. schedule_overrides
create table public.schedule_overrides (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  override_date date not null,
  is_day_off boolean not null default true,
  custom_start time,
  custom_end time,
  check (is_day_off or (custom_start is not null and custom_end is not null and custom_end > custom_start)),
  unique (specialist_id, override_date)
);

-- 7. appointments
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_user_id uuid not null references public.users(id) on delete restrict,
  specialist_id uuid not null references public.specialists(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  appointment_date date not null,
  start_time time not null,
  end_time time not null,
  patient_full_name text not null,
  patient_phone text not null,
  comment text,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','cancelled')),
  rejection_reason text,
  decided_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  -- no two active bookings of one specialist may overlap (protects against double booking)
  constraint appointments_no_overlap exclude using gist (
    specialist_id with =,
    tsrange(appointment_date + start_time, appointment_date + end_time, '[)') with &&
  ) where (status in ('pending','confirmed'))
);

-- 8. bot_states
create table public.bot_states (
  telegram_id bigint primary key,
  state text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 9. audit_logs
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_telegram_id bigint,
  action text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- indexes
create index appointments_specialist_date_idx on public.appointments (specialist_id, appointment_date) where status in ('pending','confirmed');
create index appointments_patient_idx on public.appointments (patient_user_id, created_at desc);
create index appointments_status_idx on public.appointments (status, created_at);
create index appointments_service_idx on public.appointments (service_id);
create index specialist_services_service_idx on public.specialist_services (service_id);
create index schedule_overrides_date_idx on public.schedule_overrides (specialist_id, override_date);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index bot_states_updated_idx on public.bot_states (updated_at);

-- RLS: enabled everywhere, no policies => anon/authenticated have no access.
-- All access goes through Edge Functions using the service_role key.
alter table public.users enable row level security;
alter table public.specialists enable row level security;
alter table public.services enable row level security;
alter table public.specialist_services enable row level security;
alter table public.work_schedules enable row level security;
alter table public.schedule_overrides enable row level security;
alter table public.appointments enable row level security;
alter table public.bot_states enable row level security;
alter table public.audit_logs enable row level security;

revoke all on all tables in schema public from anon, authenticated;

-- public bucket for specialist / service photos
insert into storage.buckets (id, name, public)
values ('photos', 'photos', true)
on conflict (id) do nothing;
