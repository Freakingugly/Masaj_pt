-- Prevent simultaneous pending/confirmed appointments for the same specialist
-- from occupying overlapping time ranges. Requires btree_gist (already enabled).
alter table public.appointments
  add constraint appointments_no_overlap_excl
  exclude using gist (
    specialist_id with =,
    tsrange(appointment_date + start_time, appointment_date + end_time, '[)') with &&
  )
  where (status in ('pending', 'confirmed'));
