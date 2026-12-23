-- renew production cloud data schema.
-- Run in a dedicated Supabase project for this app, never share project credentials
-- between unrelated environments. Enable Supabase Auth before enabling client sync.

create table if not exists public.app_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  app_id text not null check (app_id = 'renew'),
  record_key text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, app_id, record_key)
);

alter table public.app_records enable row level security;

create policy "renew_users_read_own"
  on public.app_records for select
  to authenticated
  using (auth.uid() = user_id and app_id = 'renew');

create policy "renew_users_insert_own"
  on public.app_records for insert
  to authenticated
  with check (auth.uid() = user_id and app_id = 'renew');

create policy "renew_users_update_own"
  on public.app_records for update
  to authenticated
  using (auth.uid() = user_id and app_id = 'renew')
  with check (auth.uid() = user_id and app_id = 'renew');

create policy "renew_users_delete_own"
  on public.app_records for delete
  to authenticated
  using (auth.uid() = user_id and app_id = 'renew');

create index if not exists app_records_user_updated
  on public.app_records (user_id, updated_at desc);

-- The anon key is designed for client use only when RLS is enabled.
-- NEVER put a service_role key in the mobile app or commit credentials to Git.
