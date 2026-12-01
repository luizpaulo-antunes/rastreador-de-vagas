-- Execute este arquivo uma única vez no SQL Editor do Supabase.
create table if not exists public.job_applications (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists job_applications_user_updated_idx
  on public.job_applications (user_id, updated_at desc);

alter table public.job_applications enable row level security;

drop policy if exists "Users read own jobs" on public.job_applications;
create policy "Users read own jobs" on public.job_applications
  for select using (auth.uid() = user_id);

drop policy if exists "Users create own jobs" on public.job_applications;
create policy "Users create own jobs" on public.job_applications
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own jobs" on public.job_applications;
create policy "Users update own jobs" on public.job_applications
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own jobs" on public.job_applications;
create policy "Users delete own jobs" on public.job_applications
  for delete using (auth.uid() = user_id);

revoke all on table public.job_applications from anon;
grant select, insert, update, delete on table public.job_applications to authenticated;
