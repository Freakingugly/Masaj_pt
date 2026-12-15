-- Track the later operational change from hourly to per-minute cleanup.
-- The production cron job already uses this schedule; this migration makes
-- that state reproducible for new environments.
select cron.unschedule(jobid)
from cron.job
where jobname = 'masaj-delete-closed-chat-messages';

select cron.schedule(
  'masaj-delete-closed-chat-messages',
  '* * * * *',
  $job$
    delete from public.appointment_messages m
    using public.appointments a
    where m.appointment_id = a.id
      and a.chat_closed_at is not null
      and a.chat_delete_at is not null
      and a.chat_delete_at <= now();
  $job$
);
