-- Annual reading goals for The Grand Library.
-- Run once in Supabase Dashboard > SQL Editor.
-- Stores one shared page target per calendar year.

create table if not exists public.annual_reading_goals (
  year integer primary key check (year between 2000 and 2200),
  target_pages integer not null check (target_pages between 1 and 1000000),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists annual_reading_goals_updated_at_idx
  on public.annual_reading_goals (updated_at);

drop trigger if exists annual_reading_goals_set_updated_at on public.annual_reading_goals;
create trigger annual_reading_goals_set_updated_at
  before update on public.annual_reading_goals
  for each row execute function public.set_updated_at();

alter table public.annual_reading_goals enable row level security;

drop policy if exists "Library members can read annual goals" on public.annual_reading_goals;
create policy "Library members can read annual goals"
  on public.annual_reading_goals
  for select to authenticated
  using (public.is_library_member());

drop policy if exists "Library members can create annual goals" on public.annual_reading_goals;
create policy "Library members can create annual goals"
  on public.annual_reading_goals
  for insert to authenticated
  with check (public.is_library_member());

drop policy if exists "Library members can update annual goals" on public.annual_reading_goals;
create policy "Library members can update annual goals"
  on public.annual_reading_goals
  for update to authenticated
  using (public.is_library_member())
  with check (public.is_library_member());

grant select, insert, update on public.annual_reading_goals to authenticated;
revoke all on public.annual_reading_goals from anon;
