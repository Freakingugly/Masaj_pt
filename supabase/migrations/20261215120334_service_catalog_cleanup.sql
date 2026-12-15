-- Keep the public service catalog in sync with real specialist assignments.
-- Historical appointments and one-time equipment charges must remain referentially valid.

create or replace function public.remove_specialist_service(
  p_specialist_id uuid,
  p_service_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_removed boolean := false;
  v_remaining integer := 0;
  v_has_history boolean := false;
  v_deleted boolean := false;
  v_archived boolean := false;
begin
  delete from public.specialist_services
   where specialist_id = p_specialist_id and service_id = p_service_id;
  get diagnostics v_remaining = row_count;
  v_removed := v_remaining > 0;
  if not v_removed then
    raise exception 'Послугу спеціаліста не знайдено' using errcode = 'P0002';
  end if;

  select count(*) into v_remaining
    from public.specialist_services
   where service_id = p_service_id;

  if v_remaining = 0 then
    select exists(select 1 from public.appointments where service_id = p_service_id)
        or exists(select 1 from public.patient_service_equipment_charges where service_id = p_service_id)
      into v_has_history;

    if v_has_history then
      update public.services set is_active = false where id = p_service_id;
      v_archived := true;
    else
      delete from public.services where id = p_service_id;
      v_deleted := true;
    end if;
  end if;

  return jsonb_build_object(
    'removed', true,
    'remaining_assignments', v_remaining,
    'service_deleted', v_deleted,
    'service_archived', v_archived
  );
end;
$$;

create or replace function public.admin_remove_service(p_service_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_remaining integer := 0;
  v_has_history boolean := false;
  v_deleted boolean := false;
  v_archived boolean := false;
begin
  if not exists(select 1 from public.services where id = p_service_id) then
    raise exception 'Послугу не знайдено' using errcode = 'P0002';
  end if;

  delete from public.specialist_services where service_id = p_service_id;

  select exists(select 1 from public.appointments where service_id = p_service_id)
      or exists(select 1 from public.patient_service_equipment_charges where service_id = p_service_id)
    into v_has_history;

  if v_has_history then
    update public.services set is_active = false where id = p_service_id;
    v_archived := true;
  else
    delete from public.services where id = p_service_id;
    v_deleted := true;
  end if;

  return jsonb_build_object(
    'removed', true,
    'service_deleted', v_deleted,
    'service_archived', v_archived
  );
end;
$$;

revoke all on function public.remove_specialist_service(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_remove_service(uuid) from public, anon, authenticated;
grant execute on function public.remove_specialist_service(uuid, uuid) to service_role;
grant execute on function public.admin_remove_service(uuid) to service_role;
