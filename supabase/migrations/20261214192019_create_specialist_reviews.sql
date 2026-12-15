create table if not exists public.specialist_reviews (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.appointments(id) on delete cascade,
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  patient_user_id uuid not null references public.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint specialist_reviews_comment_length check (comment is null or char_length(comment) <= 1000)
);

create index if not exists idx_specialist_reviews_specialist_published
  on public.specialist_reviews (specialist_id, created_at desc)
  where is_published = true;

create index if not exists idx_specialist_reviews_patient
  on public.specialist_reviews (patient_user_id, created_at desc);

alter table public.specialist_reviews enable row level security;
revoke all on table public.specialist_reviews from anon, authenticated;
grant all on table public.specialist_reviews to service_role;
