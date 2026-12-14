-- Appointment lifecycle and specialist earnings privacy
alter table public.specialists
  add column if not exists share_earnings boolean not null default false;

alter table public.appointments
  drop constraint if exists appointments_status_check;

alter table public.appointments
  add constraint appointments_status_check
  check (status = any (array['pending','confirmed','completed','no_show','rejected','cancelled']::text[]));

-- Complete confirmed appointments automatically every minute using Kyiv local time.
create extension if not exists pg_cron;

select cron.schedule(
  'masaj-complete-expired-appointments',
  '* * * * *',
  $$
    update public.appointments
    set status = 'completed'
    where status = 'confirmed'
      and (
        appointment_date < (now() at time zone 'Europe/Kyiv')::date
        or (
          appointment_date = (now() at time zone 'Europe/Kyiv')::date
          and end_time <= (now() at time zone 'Europe/Kyiv')::time
        )
      );
  $$
);
