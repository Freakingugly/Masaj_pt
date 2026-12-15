alter table public.specialist_services
  add column if not exists is_active boolean not null default true,
  add column if not exists custom_price numeric(10,2),
  add column if not exists custom_duration_minutes integer,
  add column if not exists created_at timestamptz not null default now();

alter table public.specialist_services
  drop constraint if exists specialist_services_custom_duration_minutes_check;
alter table public.specialist_services
  add constraint specialist_services_custom_duration_minutes_check
  check (custom_duration_minutes is null or custom_duration_minutes between 5 and 480);

alter table public.specialist_services
  drop constraint if exists specialist_services_custom_price_check;
alter table public.specialist_services
  add constraint specialist_services_custom_price_check
  check (custom_price is null or custom_price between 0 and 1000000);

create table if not exists public.work_schedule_intervals (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  day_of_week integer not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint work_schedule_intervals_valid_time check (end_time > start_time)
);
create index if not exists work_schedule_intervals_lookup
  on public.work_schedule_intervals(specialist_id, day_of_week, start_time);

create table if not exists public.schedule_override_intervals (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  override_date date not null,
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  constraint schedule_override_intervals_valid_time check (end_time > start_time)
);
create index if not exists schedule_override_intervals_lookup
  on public.schedule_override_intervals(specialist_id, override_date, start_time);

insert into public.work_schedule_intervals(specialist_id, day_of_week, start_time, end_time, is_active)
select specialist_id, day_of_week, start_time, end_time, is_working
from public.work_schedules
where is_working = true
  and not exists (
    select 1 from public.work_schedule_intervals i
    where i.specialist_id = work_schedules.specialist_id
      and i.day_of_week = work_schedules.day_of_week
  );

insert into public.schedule_override_intervals(specialist_id, override_date, start_time, end_time)
select specialist_id, override_date, custom_start, custom_end
from public.schedule_overrides
where is_day_off = false and custom_start is not null and custom_end is not null
  and not exists (
    select 1 from public.schedule_override_intervals i
    where i.specialist_id = schedule_overrides.specialist_id
      and i.override_date = schedule_overrides.override_date
  );

alter table public.work_schedule_intervals enable row level security;
alter table public.schedule_override_intervals enable row level security;
