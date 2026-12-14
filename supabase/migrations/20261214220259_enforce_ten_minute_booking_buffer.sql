-- Enforce the same 10-minute inter-appointment buffer in PostgreSQL.
-- This closes the race where two concurrent requests both pass the API availability check.
ALTER TABLE public.appointments
  DROP CONSTRAINT IF EXISTS appointments_no_overlap_excl;

ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_no_overlap_excl
  EXCLUDE USING gist (
    specialist_id WITH =,
    tsrange(
      appointment_date + start_time,
      appointment_date + end_time + interval '10 minutes',
      '[)'
    ) WITH &&
  )
  WHERE (status IN ('pending', 'confirmed'));
