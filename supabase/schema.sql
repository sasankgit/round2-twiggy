create table if not exists public.twiggy_restaurants (
  id text primary key,
  data jsonb not null
);

create table if not exists public.twiggy_dishes (
  id text primary key,
  data jsonb not null
);

create table if not exists public.twiggy_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0,
  state jsonb not null
);

alter table public.twiggy_restaurants enable row level security;
alter table public.twiggy_dishes enable row level security;
alter table public.twiggy_accounts enable row level security;

revoke all on public.twiggy_restaurants, public.twiggy_dishes, public.twiggy_accounts from anon, authenticated;
grant select, insert, update, delete on public.twiggy_restaurants, public.twiggy_dishes, public.twiggy_accounts to service_role;
