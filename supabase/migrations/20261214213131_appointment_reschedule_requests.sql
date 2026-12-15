alter table public.appointments
  add column if not exists reschedule_status text,
  add column if not exists reschedule_requested_by text,
  add column if not exists reschedule_requested_by_user_id uuid references public.users(id) on delete set null,
  add column if not exists reschedule_recipient_user_id uuid references public.users(id) on delete set null,
  add column if not exists reschedule_original_date date,
  add column if not exists reschedule_original_start_time time,
  add column if not exists reschedule_proposed_date date,
  add column if not exists reschedule_proposed_start_time time,
  add column if not exists reschedule_proposed_end_time time,
  add column if not exists reschedule_requested_at timestamptz,
  add column if not exists reschedule_responded_at timestamptz;

alter table public.appointments
  drop constraint if exists appointments_reschedule_status_check,
  add constraint appointments_reschedule_status_check
    check (reschedule_status is null or reschedule_status in ('pending','accepted','rejected')),
  drop constraint if exists appointments_reschedule_requested_by_check,
  add constraint appointments_reschedule_requested_by_check
    check (reschedule_requested_by is null or reschedule_requested_by in ('patient','specialist'));

create index if not exists idx_appointments_reschedule_recipient_pending
  on public.appointments(reschedule_recipient_user_id, reschedule_requested_at desc)
  where reschedule_status = 'pending';

create or replace function public.accept_appointment_reschedule_request(
  p_appointment_id uuid,
  p_actor_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.appointments%rowtype;
begin
  select * into v_row
  from public.appointments
  where id = p_appointment_id
  for update;

  if not found then
    raise exception 'Запис не знайдено' using errcode = 'P0002';
  end if;
  if v_row.reschedule_status is distinct from 'pending' then
    raise exception 'Запит уже оброблено' using errcode = 'P0001';
  end if;
  if v_row.reschedule_recipient_user_id is distinct from p_actor_user_id then
    raise exception 'Немає права підтвердити цей запит' using errcode = '42501';
  end if;
  if v_row.status not in ('pending','confirmed') then
    raise exception 'Запис уже не можна переносити' using errcode = 'P0001';
  end if;
  if v_row.appointment_date is distinct from v_row.reschedule_original_date
     or v_row.start_time is distinct from v_row.reschedule_original_start_time then
    raise exception 'Початковий запис уже змінився' using errcode = 'P0001';
  end if;
  if v_row.reschedule_proposed_date is null
     or v_row.reschedule_proposed_start_time is null
     or v_row.reschedule_proposed_end_time is null then
    raise exception 'Не задано новий час' using errcode = 'P0001';
  end if;

  update public.appointments
  set appointment_date = v_row.reschedule_proposed_date,
      start_time = v_row.reschedule_proposed_start_time,
      end_time = v_row.reschedule_proposed_end_time,
      reschedule_status = 'accepted',
      reschedule_responded_at = now()
  where id = p_appointment_id;

  return jsonb_build_object(
    'appointment_id', p_appointment_id,
    'date', v_row.reschedule_proposed_date,
    'start_time', v_row.reschedule_proposed_start_time
  );
end;
$$;

revoke all on function public.accept_appointment_reschedule_request(uuid, uuid) from public;
revoke all on function public.accept_appointment_reschedule_request(uuid, uuid) from anon, authenticated;
grant execute on function public.accept_appointment_reschedule_request(uuid, uuid) to service_role;
