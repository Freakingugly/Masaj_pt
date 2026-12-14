# Masaj.pt — Telegram Mini App

Вебзастосунок для онлайн-запису на масаж через Telegram.

## Структура

```text
.
├── index.html                 # HTML-оболонка застосунку
├── css/
│   └── styles.css             # Стилі та адаптивне оформлення
├── js/
│   └── app.js                 # Клієнтська логіка, Telegram WebApp та API
├── tests/
│   └── check-structure.mjs    # Статичні перевірки структури
└── .github/workflows/
    └── checks.yml             # Автоматичні перевірки при push/PR
```

Клієнтський код розділено на HTML, CSS та JavaScript. Логіку бронювання і контракти API під час цього рефакторингу не змінювали.

### Supabase

Проєкт: `fzhhiwyyvvzmakmhumdj`.

Вихідні файли Edge Functions і SQL-міграцій потрібно зберігати в репозиторії окремо від deployed стану Supabase. Наразі вони ще не додані до цього репозиторію; не вважайте наявність функцій у Supabase резервною копією їхнього коду.

## Перевірка

Потрібен Node.js 20 або новіший:

```bash
node --check js/app.js
node tests/check-structure.mjs
```

## Розгортання

Публікуйте `index.html` разом із каталогами `css/` та `js/` на тому самому статичному хостингу. Не завантажуйте лише HTML-файл: він підключає зовнішні файли стилів і логіки.
