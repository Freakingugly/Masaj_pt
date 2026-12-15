-- Reconstructed from the live production catalog for migration-history recovery.
-- The production migration history records this version as already applied.
-- Source SQL was not present in repository history; definitions below were read
-- from information_schema, pg_constraint, pg_indexes and pg_policies.
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  category text not null,
  subject text not null,
  message text not null,
  status text not null default 'open',
  admin_reply text,
  replied_by uuid references public.users(id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint support_tickets_category_check
    check (category = any (array['complaint','bug','booking','payment','account','other']::text[])),
  constraint support_tickets_message_check
    check (char_length(message) >= 10 and char_length(message) <= 5000),
  constraint support_tickets_status_check
    check (status = any (array['open','in_progress','resolved','closed']::text[])),
  constraint support_tickets_subject_check
    check (char_length(subject) >= 3 and char_length(subject) <= 120)
);

create index if not exists idx_support_tickets_replied_by
  on public.support_tickets(replied_by)
  where replied_by is not null;
create index if not exists idx_support_tickets_status_created
  on public.support_tickets(status, created_at desc);
create index if not exists idx_support_tickets_user_created
  on public.support_tickets(user_id, created_at desc);

alter table public.support_tickets enable row level security;
revoke all on table public.support_tickets from public, anon, authenticated;
grant all on table public.support_tickets to service_role;
