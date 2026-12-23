alter table public.partner_salon_services
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists duration_minutes integer,
  add column if not exists price numeric(10,2);

update public.partner_salon_services as salon_service
set
  title = coalesce(salon_service.title, service.title),
  description = coalesce(salon_service.description, service.description),
  duration_minutes = coalesce(salon_service.duration_minutes, service.duration_minutes),
  price = coalesce(salon_service.price, service.price)
from public.services as service
where service.id = salon_service.service_id
  and (
    salon_service.title is null
    or salon_service.duration_minutes is null
    or salon_service.price is null
  );

alter table public.partner_salon_services
  alter column title set not null,
  alter column duration_minutes set not null,
  alter column price set not null;

alter table public.partner_salon_services
  add constraint partner_salon_services_duration_check
    check (duration_minutes between 5 and 480),
  add constraint partner_salon_services_price_check
    check (price >= 0 and price <= 1000000);
