-- Appointment lifecycle and specialist earnings privacy
alter table public.specialists
  add column if not exists share_earnings boolean not null default false;

alter table public.appointments
  drop constraint if exists appointments_status_check;

alter table public.appointments
  add constraint appointments_status_check
  check (status = any (array['pending','confirmed','completed','no_show','rejected','cancelled']::text[]));
