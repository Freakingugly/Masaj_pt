create table if not exists public.partner_brand_products (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 160),
  description text,
  category text,
  price numeric(12,2) not null default 0 check (price >= 0 and price <= 100000000),
  currency text not null default 'UAH' check (currency in ('UAH','EUR','USD')),
  image_url text,
  product_url text,
  availability text not null default 'in_stock' check (availability in ('in_stock','on_order','out_of_stock')),
  is_active boolean not null default true,
  created_by_user_id uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists partner_brand_products_profile_active_idx
  on public.partner_brand_products(partner_profile_id, is_active, created_at desc);
create index if not exists partner_brand_products_category_idx
  on public.partner_brand_products(category) where is_active = true;

alter table public.partner_brand_products enable row level security;
revoke all on public.partner_brand_products from anon, authenticated;
