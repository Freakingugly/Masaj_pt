alter table public.appointments
  add column if not exists service_title_snapshot text,
  add column if not exists service_price_snapshot numeric(10,2),
  add column if not exists service_duration_snapshot integer;
