create extension if not exists pg_net;

alter table public.appointments
  add column if not exists reminder_24h_sent_at timestamptz,
  add column if not exists reminder_2h_sent_at timestamptz;

select vault.create_secret(encode(gen_random_bytes(48), 'hex'),
  'masaj_reminder_cron_secret',
  'Private authorization secret for scheduled appointment reminder Edge Function')
where not exists (select 1 from vault.secrets where name = 'masaj_reminder_cron_secret');

select cron.unschedule(jobid)
from cron.job
where jobname = 'masaj-appointment-reminders';

select cron.schedule(
  'masaj-appointment-reminders',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://fzhhiwyyvvzmakmhumdj.supabase.co/functions/v1/api/internal/reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-reminder-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'masaj_reminder_cron_secret')
      ),
      body := '{}'::jsonb
    );
  $job$
);