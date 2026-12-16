# Masaj.pt — Telegram Mini App

Вебзастосунок для онлайн-запису на масаж через Telegram.

## Структура

```text
.
├── index.html
├── css/
│   └── styles.css
├── js/
│   ├── app.js
│   └── modules/
│       ├── utils.js
│       ├── location.js
│       ├── api-client.js
│       ├── reviews.js
│       ├── booking-views.js
│       ├── patient-area.js
│       ├── specialist-area.js
│       ├── admin-area.js
│       ├── information-views.js
│       ├── patient-actions.js
│       ├── specialist-actions.js
│       ├── admin-actions.js
│       ├── navigation-actions.js
│       ├── actions.js
│       └── events.js
├── supabase/
│   ├── functions/
│   │   └── api/
│   │       ├── index.ts
│   │       ├── shared.ts
│   │       └── schedule-guards.mjs
│   └── migrations/
├── docs/
│   ├── database-migrations.md
│   ├── backup-restore.md
│   └── manual-e2e-checklist.md
├── tests/
│   ├── check-structure.mjs
│   ├── schedule-guards.test.mjs
│   └── telegram-retries.test.mjs
└── .github/workflows/
    └── checks.yml
```

## Архітектура фронтенду

`index.html` підключає модулі з атрибутом `defer` у визначеному порядку, а `app.js` — останнім. Не переставляйте ці теги: основний застосунок отримує готові модулі через відповідні об’єкти `window.Masaj…`.

- `utils.js` — екранування HTML, форматування дати/ціни, телефон і статуси.
- `location.js` — нормалізація населених пунктів, доступні локації та пошук сусідніх населених пунктів.
- `api-client.js` — єдина точка HTTP-запитів до Edge Function.
- `reviews.js` — відображення та завантаження публічних відгуків.
- `booking-views.js` — рендеринг чотирьох кроків запису.
- `patient-area.js` — кабінет клієнта, записи, чат і перенесення.
- `specialist-area.js` — кабінет спеціаліста, заявки, графік, послуги та профіль.
- `admin-area.js` — адміністративна панель, аналітика, користувачі, послуги, графіки та черга підтримки.
- `information-views.js` — сторінка технічної підтримки клієнта, юридичні документи та нижній блок навігації до них.
- `patient-actions.js` — дії пацієнта: записи, чат, скасування та відповіді на перенесення.
- `specialist-actions.js` — заявки, графік, послуги, профіль і календар спеціаліста.
- `admin-actions.js` — керування користувачами, послугами, графіками, відгуками й аналітикою.
- `navigation-actions.js` — перемикання вкладок, кроків запису, юридичних сторінок і навігації.
- `actions.js` — тонкий диспетчер, який передає дію відповідному доменному модулю.
- `events.js` — централізована реєстрація подій форми, клавіатури, кліків, змін полів і введення.
- `app.js` — спільний стан, початкове завантаження та композиція модулів.

Кожен новий фронтенд-модуль має окрему перевірку синтаксису та поведінкові тести. Логіку впливу змін графіка на наявні записи перевіряє `tests/schedule-guards.test.mjs`, а повторні спроби доставки Telegram — `tests/telegram-retries.test.mjs`. Модулі підключаються в `index.html` у визначеному порядку; залежності передаються через фабрики.

## Вихідні та зміни графіка

Зміна щотижневого графіка або встановлення особливої дати не скасовує вже створені записи. API перевіряє майбутні активні записи, які більше не відповідають новим робочим інтервалам, і повертає їх кількість. Спеціаліст отримує попередження та самостійно узгоджує перенесення або скасування з пацієнтами через чат чи керування записами.

## Експлуатаційна документація

- [Історія та синхронізація міграцій БД](docs/database-migrations.md)
- [Резервне копіювання та відновлення БД, Storage і Edge Functions](docs/backup-restore.md)
- [Ручна наскрізна перевірка Telegram Mini App](docs/manual-e2e-checklist.md)

## Захист від надмірних запитів

API використовує атомарний лічильник у Postgres окремо для кожного Telegram-користувача: загальний ліміт — 180 запитів/хв (для адміністратора 300), записуючі запити — 60/хв (для адміністратора 120). Додаткові ліміти: бронювання — 5 за 10 хв, перенесення — 5 за 10 хв, чат — 20 повідомлень/хв, звернення підтримки — 3/год, відгуки — 5/год. При перевищенні повертається HTTP 429 із заголовком `Retry-After`. Telegram-бот окремо обмежує 60 оновлень від одного користувача за хвилину.

## Можливості

- Онлайн-запис клієнта до спеціаліста.
- Кабінет спеціаліста для заявок, послуг і графіка.
- Власні послуги спеціаліста: створення, тимчасове призупинення та видалення зі свого переліку.
- Окрема ціна та тривалість послуги для спеціаліста.
- Кілька робочих інтервалів на день і винятки для окремих дат.
- Адміністративна панель для керування спеціалістами, послугами, користувачами та журналом дій.
- Адаптивний інтерфейс для телефонів і комп’ютерів.

## Supabase

Проєкт: `fzhhiwyyvvzmakmhumdj`.

Вихідний код Edge Function `api` зберігається в `supabase/functions/api/`; `schedule-guards.mjs` — чистий helper для перевірки впливу нового графіка на записи. SQL-міграції — у `supabase/migrations/`. Після зміни функції оновлюйте її deployed версію в Supabase; після зміни схеми додавайте відповідну міграцію в репозиторій.

## Перевірка

Потрібен Node.js 20 або новіший:

```bash
node --check js/app.js
node tests/check-structure.mjs
node --test tests/schedule-guards.test.mjs
node --test tests/telegram-retries.test.mjs
```

GitHub Actions автоматично запускає статичні перевірки після push.

## Розгортання

Публікуйте `index.html` разом із каталогами `css/` та `js/` на тому самому статичному хостингу. Не завантажуйте лише HTML-файл: він підключає зовнішні файли стилів і логіки.


### Patient area module
`js/modules/patient-area.js` contains patient appointment history, chat rendering and polling, and rescheduling proposal UI. It receives state, API, rendering and utility dependencies through `createPatientArea`.


### Specialist area module
`js/modules/specialist-area.js` contains specialist/admin cabinet data loading, appointment inbox, calendar, schedule, service and profile views, plus rejection dialog. Shared state, API, rendering helpers and rescheduling controls are injected through `createSpecialistArea`.
