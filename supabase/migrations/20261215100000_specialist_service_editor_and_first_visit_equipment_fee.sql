alter table public.specialist_services
  add column if not exists custom_title text,
  add column if not exists custom_description text,
  add column if not exists equipment_fee numeric(10,2) not null default 0,
  add column if not exists equipment_fee_title text;

alter table public.specialist_services
  add constraint specialist_services_equipment_fee_check
  check (equipment_fee >= 0 and equipment_fee <= 1000000);

alter table public.appointments
  add column if not exists service_equipment_fee_snapshot numeric(10,2) not null default 0,
  add column if not exists service_equipment_fee_title_snapshot text;

create table if not exists public.patient_service_equipment_charges (
  patient_user_id uuid not null references public.users(id) on delete restrict,
  specialist_id uuid not null references public.specialists(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  appointment_id uuid not null unique references public.appointments(id) on delete cascade deferrable initially deferred,
  amount numeric(10,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  primary key (patient_user_id, specialist_id, service_id)
);

insert into public.patient_service_equipment_charges
  (patient_user_id, specialist_id, service_id, appointment_id, amount)
select distinct on (patient_user_id, specialist_id, service_id)
  patient_user_id, specialist_id, service_id, id, 0
from public.appointments
where status = 'completed'
order by patient_user_id, specialist_id, service_id, appointment_date, start_time, created_at, id
on conflict (patient_user_id, specialist_id, service_id) do nothing;

alter table public.patient_service_equipment_charges enable row level security;
revoke all on public.patient_service_equipment_charges from anon, authenticated;

create or replace function public.create_appointment_with_equipment_fee(
  p_patient_user_id uuid,
  p_specialist_id uuid,
  p_service_id uuid,
  p_appointment_date date,
  p_start_time time,
  p_end_time time,
  p_patient_full_name text,
  p_patient_phone text,
  p_comment text,
  p_service_title text,
  p_service_price numeric,
  p_service_duration integer,
  p_equipment_fee numeric,
  p_equipment_fee_title text
) returns setof public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_appointment_id uuid := gen_random_uuid();
  v_fee numeric(10,2) := 0;
  v_fee_title text := null;
begin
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
    service_equipment_fee_snapshot, service_equipment_fee_title_snapshot
  ) values (
    v_appointment_id, p_patient_user_id, p_specialist_id, p_service_id, p_appointment_date,
    p_start_time, p_end_time, p_patient_full_name, p_patient_phone, p_comment, 'pending',
    p_service_title, p_service_price, p_service_duration, v_fee, v_fee_title
  ) returning *;
end;
$$;

revoke all on function public.create_appointment_with_equipment_fee(
  uuid,uuid,uuid,date,time,time,text,text,text,text,numeric,integer,numeric,text
) from public, anon, authenticated;
grant execute on function public.create_appointment_with_equipment_fee(
  uuid,uuid,uuid,date,time,time,text,text,text,text,numeric,integer,numeric,text
) to service_role;
