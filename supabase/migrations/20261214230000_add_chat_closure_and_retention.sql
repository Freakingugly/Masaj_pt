alter table public.appointments
  add column if not exists chat_closed_at timestamptz,
  add column if not exists chat_delete_at timestamptz,
  add column if not exists chat_closed_by uuid references public.users(id) on delete set null;

create index if not exists idx_appointments_chat_delete_at
  on public.appointments(chat_delete_at)
  where chat_delete_at is not null;

select cron.unschedule(jobid) from cron.job where jobname='masaj-delete-closed-chat-messages';

select cron.schedule(
  'masaj-delete-closed-chat-messages',
  '0 * * * *',
  $job$
    delete from public.appointment_messages m
    using public.appointments a
    where m.appointment_id = a.id
      and a.chat_closed_at is not null
      and a.chat_delete_at is not null
      and a.chat_delete_at <= now();
  $job$
);