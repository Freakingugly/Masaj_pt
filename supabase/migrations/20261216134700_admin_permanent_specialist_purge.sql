create or replace function public.admin_purge_specialist(p_specialist_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  v_specialist public.specialists%rowtype;
  v_appointment_count integer := 0;
  v_review_count integer := 0;
begin
  select * into v_specialist
  from public.specialists
  where id = p_specialist_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Спеціаліста не знайдено';
  end if;

  select count(*) into v_appointment_count
  from public.appointments where specialist_id = p_specialist_id;

  select count(*) into v_review_count
  from public.specialist_reviews where specialist_id = p_specialist_id;

  delete from public.patient_service_equipment_charges
  where specialist_id = p_specialist_id;

  delete from public.appointments
  where specialist_id = p_specialist_id;

  delete from public.specialists
  where id = p_specialist_id;

  update public.users
  set role = 'patient'
  where id = v_specialist.user_id and role = 'specialist';

  return jsonb_build_object(
    'specialist_id', p_specialist_id,
    'user_id', v_specialist.user_id,
    'display_name', v_specialist.display_name,
    'photo_url', v_specialist.photo_url,
    'credentials_media', coalesce(v_specialist.credentials_media, '[]'::jsonb),
    'deleted_appointments', v_appointment_count,
    'deleted_reviews', v_review_count
  );
end;
$$;

revoke all on function public.admin_purge_specialist(uuid) from public, anon, authenticated;
grant execute on function public.admin_purge_specialist(uuid) to service_role;
