-- Profiles: one row per user. Pro status is written only by the Stripe webhook (service role).
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  is_pro boolean not null default false,
  stripe_customer_id text unique,
  subscription_status text,
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select using (auth.uid() = id);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Batches: one row per tap group, bulb entry, XML import or folder scan.
create table public.batches (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  kind text not null check (kind in ('tap','bulb','xml','scan')),
  name text not null default '',
  at bigint not null,
  counts jsonb not null,
  keys text[] not null default '{}',
  cams jsonb,
  mons jsonb,
  primary key (user_id, id)
);
alter table public.batches enable row level security;

create function public.is_pro() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_pro from public.profiles where id = auth.uid()), false);
$$;

-- Anyone signed in can read their own rows (so data stays visible if Pro lapses);
-- only Pro accounts can write: cloud sync is a Pro feature.
create policy "read own batches" on public.batches for select using (auth.uid() = user_id);
create policy "pro writes own batches" on public.batches for insert with check (auth.uid() = user_id and public.is_pro());
create policy "pro updates own batches" on public.batches for update using (auth.uid() = user_id and public.is_pro()) with check (auth.uid() = user_id);
create policy "delete own batches" on public.batches for delete using (auth.uid() = user_id);
