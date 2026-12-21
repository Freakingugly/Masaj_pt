create table if not exists public.training_center_instructors (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  user_id uuid null references public.users(id) on delete set null,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 160),
  bio text null check (char_length(coalesce(bio,'')) <= 2000),
  credentials text null check (char_length(coalesce(credentials,'')) <= 2000),
  is_active boolean not null default true,
  created_by_user_id uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists training_center_instructors_profile_idx on public.training_center_instructors(partner_profile_id,is_active);

create table if not exists public.training_courses (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  instructor_id uuid null references public.training_center_instructors(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  description text null check (char_length(coalesce(description,'')) <= 4000),
  curriculum text null check (char_length(coalesce(curriculum,'')) <= 8000),
  duration_label text null check (char_length(coalesce(duration_label,'')) <= 120),
  price numeric(12,2) not null default 0 check (price >= 0),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_by_user_id uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists training_courses_profile_status_idx on public.training_courses(partner_profile_id,status,created_at desc);
create index if not exists training_courses_instructor_idx on public.training_courses(instructor_id);

create table if not exists public.training_course_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.training_courses(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text null check (char_length(coalesce(location,'')) <= 300),
  delivery_mode text not null default 'offline' check (delivery_mode in ('offline','online','hybrid')),
  capacity integer not null default 10 check (capacity between 1 and 1000),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint training_course_sessions_time_check check (ends_at > starts_at)
);
create index if not exists training_course_sessions_course_start_idx on public.training_course_sessions(course_id,status,starts_at);

create table if not exists public.training_course_enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.training_courses(id) on delete cascade,
  session_id uuid null references public.training_course_sessions(id) on delete set null,
  user_id uuid not null references public.users(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 160),
  phone text not null check (char_length(btrim(phone)) between 6 and 30),
  status text not null default 'new' check (status in ('new','approved','rejected','cancelled')),
  certificate_status text not null default 'not_issued' check (certificate_status in ('not_issued','issued')),
  certificate_number text null check (char_length(coalesce(certificate_number,'')) <= 100),
  certificate_issued_at timestamptz null,
  admin_note text null check (char_length(coalesce(admin_note,'')) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists training_course_enrollments_course_status_idx on public.training_course_enrollments(course_id,status,created_at desc);
create index if not exists training_course_enrollments_user_idx on public.training_course_enrollments(user_id,created_at desc);
create unique index if not exists training_course_enrollments_session_user_uidx on public.training_course_enrollments(session_id,user_id) where session_id is not null and status <> 'cancelled';

alter table public.training_center_instructors enable row level security;
alter table public.training_courses enable row level security;
alter table public.training_course_sessions enable row level security;
alter table public.training_course_enrollments enable row level security;
revoke all on public.training_center_instructors, public.training_courses, public.training_course_sessions, public.training_course_enrollments from anon, authenticated;
grant all on public.training_center_instructors, public.training_courses, public.training_course_sessions, public.training_course_enrollments to service_role;
