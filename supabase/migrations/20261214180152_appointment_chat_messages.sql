create table if not exists public.appointment_messages (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  sender_user_id uuid not null references public.users(id) on delete restrict,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists appointment_messages_conversation_idx
  on public.appointment_messages (appointment_id, created_at, id);
create index if not exists appointment_messages_unread_idx
  on public.appointment_messages (appointment_id, read_at)
  where read_at is null;

alter table public.appointment_messages enable row level security;
revoke all on public.appointment_messages from anon, authenticated;
grant all on public.appointment_messages to service_role;

comment on table public.appointment_messages is
  'Persistent private chat messages linked to an appointment. Access is enforced by the API using verified Telegram identity.';
