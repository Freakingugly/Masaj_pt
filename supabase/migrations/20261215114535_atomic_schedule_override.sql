-- Replace a specialist's date override in one transaction.
-- The Edge Function validates user input; this function keeps the parent row and
-- interval rows atomic so a failed insert cannot leave a half-updated schedule.
create or replace function public.set_schedule_override(
  p_specialist_id uuid,
  p_override_date date,
  p_is_day_off boolean,
  p_custom_start time,
  p_custom_end time,
  p_intervals jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_start time;
  v_end time;
  v_previous_end time;
begin
  if p_specialist_id is null or p_override_date is null then
    raise exception 'Не задано спеціаліста або дату';
  end if;

  if p_intervals is null or jsonb_typeof(p_intervals) <> 'array' then
    raise exception 'Некоректний список інтервалів';
  end if;

  if not p_is_day_off then
    if (p_custom_start is null) <> (p_custom_end is null) then
      raise exception 'Потрібно вказати початок і кінець інтервалу';
    end if;
    if p_custom_start is not null and p_custom_end <= p_custom_start then
      raise exception 'Кінець має бути пізніше за початок';
    end if;
  end if;

  insert into public.schedule_overrides (
    specialist_id, override_date, is_day_off, custom_start, custom_end
  )
  values (
    p_specialist_id, p_override_date, p_is_day_off,
    case when p_is_day_off then null else p_custom_start end,
    case when p_is_day_off then null else p_custom_end end
  )
  on conflict (specialist_id, override_date) do update
  set is_day_off = excluded.is_day_off,
      custom_start = excluded.custom_start,
      custom_end = excluded.custom_end;

  delete from public.schedule_override_intervals
  where specialist_id = p_specialist_id
    and override_date = p_override_date;

  if not p_is_day_off then
    for v_item in
      select value
      from jsonb_array_elements(p_intervals) as item(value)
      order by (value ->> 'start_time')::time
    loop
      v_start := (v_item ->> 'start_time')::time;
      v_end := (v_item ->> 'end_time')::time;

      if v_start is null or v_end is null or v_end <= v_start then
        raise exception 'Некоректний інтервал часу';
      end if;
      if v_previous_end is not null and v_start < v_previous_end then
        raise exception 'Інтервали часу перетинаються';
      end if;

      insert into public.schedule_override_intervals (
        specialist_id, override_date, start_time, end_time
      )
      values (p_specialist_id, p_override_date, v_start, v_end);

      v_previous_end := v_end;
    end loop;
  end if;
end;
$$;

revoke all on function public.set_schedule_override(uuid, date, boolean, time, time, jsonb)
  from public, anon, authenticated;
grant execute on function public.set_schedule_override(uuid, date, boolean, time, time, jsonb)
  to service_role;
