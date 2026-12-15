-- Formalize the lifecycle/privacy SQL that was originally applied manually.
alter table public.specialists
  add column if not exists share_earnings boolean not null default false;

alter table public.appointments
  drop constraint if exists appointments_status_check;

alter table public.appointments
  add constraint appointments_status_check
  check (status = any (array['pending','confirmed','completed','no_show','rejected','cancelled']::text[]));

create extension if not exists pg_cron;

select cron.unschedule(jobid)
from cron.job
where jobname = 'masaj-complete-expired-appointments';

select cron.schedule(
  'masaj-complete-expired-appointments',
  '* * * * *',
  $job$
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
  $job$
);
