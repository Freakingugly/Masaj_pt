-- placeholder accounts for test specialists (negative telegram_id = not linked to a real Telegram user yet)
insert into public.users (telegram_id, username, full_name, role) values
  (-1001, null, 'Олена Коваль', 'specialist'),
  (-1002, null, 'Андрій Мельник', 'specialist');

insert into public.specialists (user_id, display_name, bio, experience_years, slot_step_minutes)
select u.id, v.name, v.bio, v.exp, 30
from (values
  (-1001::bigint, 'Олена Коваль', 'Сертифікований масажист, спеціалізація — класичний та лікувальний масаж спини.', 8),
  (-1002::bigint, 'Андрій Мельник', 'Працює зі спортивним та релаксаційним масажем, допомагає при тривалих навантаженнях.', 5)
) as v(tg, name, bio, exp)
join public.users u on u.telegram_id = v.tg;

insert into public.services (title, description, duration_minutes, price) values
  ('Класичний масаж', 'Загальний розслабляючий масаж тіла.', 60, 800),
  ('Лікувальний масаж спини', 'Допомагає при болях і напрузі в спині та шиї.', 45, 700),
  ('Релакс-масаж', 'Повільний масаж для зняття стресу й відновлення.', 90, 1100);

-- Олена: усі 3 послуги; Андрій: класичний + релакс
insert into public.specialist_services (specialist_id, service_id)
select sp.id, s.id
from public.specialists sp
join public.services s on (
  sp.display_name = 'Олена Коваль'
  or (sp.display_name = 'Андрій Мельник' and s.title in ('Класичний масаж','Релакс-масаж'))
);

-- Mon-Fri 09:00-18:00 (1..5)
insert into public.work_schedules (specialist_id, day_of_week, start_time, end_time, is_working)
select sp.id, d, time '09:00', time '18:00', true
from public.specialists sp, generate_series(1,5) as d;
