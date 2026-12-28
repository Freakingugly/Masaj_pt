-- Keep the salon relationship on the booking itself so later team/service
-- changes cannot redirect or erase ownership of historical appointments.
alter table public.appointments
  add column if not exists partner_profile_id uuid
  references public.partner_profiles(id) on delete set null;

create index if not exists idx_appointments_partner_profile_date
  on public.appointments (partner_profile_id, appointment_date desc)
  where partner_profile_id is not null;

comment on column public.appointments.partner_profile_id is
  'Salon profile selected when the appointment was created; immutable booking ownership independent of later service/team assignments.';

-- Backfill only unambiguous legacy bookings. If a specialist/service pair has
-- belonged to multiple salons, leave the old appointment unassigned rather
-- than attributing it to the wrong salon.
with unique_assignments as (
  select specialist_id, service_id, min(partner_profile_id::text)::uuid as partner_profile_id
  from public.partner_salon_service_specialists
  group by specialist_id, service_id
  having count(distinct partner_profile_id) = 1
)
update public.appointments a
set partner_profile_id = u.partner_profile_id
from unique_assignments u
where a.partner_profile_id is null
  and a.specialist_id = u.specialist_id
  and a.service_id = u.service_id;

-- Replace the service-role-only RPC with a compatible overload (the final
-- argument defaults to NULL for any old 14-argument caller).
drop function if exists public.create_appointment_with_equipment_fee(
  uuid, uuid, uuid, date, time without time zone, time without time zone,
  text, text, text, text, numeric, integer, numeric, text
);

create function public.create_appointment_with_equipment_fee(
  p_patient_user_id uuid,
  p_specialist_id uuid,
  p_service_id uuid,
  p_appointment_date date,
  p_start_time time without time zone,
  p_end_time time without time zone,
  p_patient_full_name text,
  p_patient_phone text,
  p_comment text,
  p_service_title text,
  p_service_price numeric,
  p_service_duration integer,
  p_equipment_fee numeric,
  p_equipment_fee_title text,
  p_partner_profile_id uuid default null
)
returns setof public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_appointment_id uuid := gen_random_uuid();
  v_fee numeric(10,2) := 0;
  v_fee_title text := null;
begin
  if p_partner_profile_id is not null and not exists (
    select 1
    from public.partner_profiles p
    join public.partner_team_specialists ts
      on ts.partner_profile_id = p.id
     and ts.specialist_id = p_specialist_id
     and ts.status = 'active'
    join public.partner_salon_services ss
      on ss.partner_profile_id = p.id
     and ss.service_id = p_service_id
     and ss.is_active = true
    join public.partner_salon_service_specialists sss
      on sss.partner_profile_id = p.id
     and sss.service_id = p_service_id
     and sss.specialist_id = p_specialist_id
     and sss.is_active = true
    where p.id = p_partner_profile_id
      and p.partner_type = 'salon_spa_studio'
      and p.status = 'approved'
      and p.is_public = true
  ) then
    raise exception 'Salon, specialist or service assignment is no longer available'
      using errcode = '23514';
  end if;

  if coalesce(p_equipment_fee, 0) > 0 then
    insert into public.patient_service_equipment_charges
      (patient_user_id, specialist_id, service_id, appointment_id, amount)
    values (p_patient_user_id, p_specialist_id, p_service_id, v_appointment_id, p_equipment_fee)
    on conflict (patient_user_id, specialist_id, service_id) do nothing;
    if found then
      v_fee := p_equipment_fee;
      v_fee_title := nullif(trim(p_equipment_fee_title), '');
    end if;
  end if;

  return query
  insert into public.appointments (
    id, patient_user_id, specialist_id, service_id, appointment_date,
    start_time, end_time, patient_full_name, patient_phone, comment, status,
    service_title_snapshot, service_price_snapshot, service_duration_snapshot,
    service_equipment_fee_snapshot, service_equipment_fee_title_snapshot,
    partner_profile_id
  ) values (
    v_appointment_id, p_patient_user_id, p_specialist_id, p_service_id, p_appointment_date,
    p_start_time, p_end_time, p_patient_full_name, p_patient_phone, p_comment, 'pending',
    p_service_title, p_service_price, p_service_duration, v_fee, v_fee_title,
    p_partner_profile_id
  ) returning *;
end;
$function$;

revoke all on function public.create_appointment_with_equipment_fee(
  uuid, uuid, uuid, date, time without time zone, time without time zone,
  text, text, text, text, numeric, integer, numeric, text, uuid
) from public, anon, authenticated;
grant execute on function public.create_appointment_with_equipment_fee(
  uuid, uuid, uuid, date, time without time zone, time without time zone,
  text, text, text, text, numeric, integer, numeric, text, uuid
) to service_role;
