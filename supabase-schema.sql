-- Выполни этот SQL в Supabase → SQL Editor → New query.
-- В таблице хранится один JSON-снимок данных на пользователя.
create table if not exists public.shiftly_user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.shiftly_user_data enable row level security;

drop policy if exists "Users can read own Shiftly data" on public.shiftly_user_data;
create policy "Users can read own Shiftly data"
  on public.shiftly_user_data for select
  to authenticated using (auth.uid() = user_id);

drop policy if exists "Users can insert own Shiftly data" on public.shiftly_user_data;
create policy "Users can insert own Shiftly data"
  on public.shiftly_user_data for insert
  to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users can update own Shiftly data" on public.shiftly_user_data;
create policy "Users can update own Shiftly data"
  on public.shiftly_user_data for update
  to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.shiftly_user_data to authenticated;

-- Включаем Realtime для уведомления других устройств об обновлении данных.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'shiftly_user_data'
  ) then
    alter publication supabase_realtime add table public.shiftly_user_data;
  end if;
end $$;
