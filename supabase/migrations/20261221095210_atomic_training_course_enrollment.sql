create or replace function public.reserve_training_course_enrollment(
  p_course_id uuid,
  p_session_id uuid,
  p_user_id uuid,
  p_full_name text,
  p_phone text
)
returns table(id uuid, status text, created_at timestamptz)
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_session public.training_course_sessions%rowtype;
begin
  if not exists (
    select 1 from public.training_courses c
    where c.id = p_course_id and c.status = 'published'
  ) then
    raise exception using errcode = 'P0001', message = 'Course is not open for enrollment';
  end if;

  select * into v_session
  from public.training_course_sessions s
  where s.id = p_session_id
    and s.course_id = p_course_id
    and s.status = 'scheduled'
    and s.starts_at > now()
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'Training group is no longer available';
  end if;

  if (
    select count(*) from public.training_course_enrollments e
    where e.session_id = p_session_id and e.status in ('new','approved')
  ) >= v_session.capacity then
    raise exception using errcode = 'P0001', message = 'No available places in this training group';
  end if;

  insert into public.training_course_enrollments(course_id,session_id,user_id,full_name,phone,status)
  values (p_course_id,p_session_id,p_user_id,p_full_name,p_phone,'new')
  on conflict do nothing
  returning training_course_enrollments.id, training_course_enrollments.status, training_course_enrollments.created_at
  into id,status,created_at;

  if not found then
    raise exception using errcode = 'P0001', message = 'Already enrolled in this training group';
  end if;

  return next;
end;
$$;

revoke all on function public.reserve_training_course_enrollment(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.reserve_training_course_enrollment(uuid,uuid,uuid,text,text) to service_role;
