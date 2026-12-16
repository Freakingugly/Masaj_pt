alter table public.specialists add column if not exists is_archived boolean not null default false;

create index if not exists specialists_active_not_archived_idx
  on public.specialists (is_active, is_archived);
