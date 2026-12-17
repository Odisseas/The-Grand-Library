-- Annual reading goals for The Grand Library.
-- Run once in Supabase Dashboard > SQL Editor.
-- This safely upgrades the earlier single-page-goal draft if it was already applied.

create table if not exists public.annual_reading_goals (
  id uuid primary key default gen_random_uuid(),
  year integer not null check (year between 2000 and 2200),
  goal_type text not null,
  target_value integer,
  book_id text references public.books(id) on delete cascade,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade an earlier version of this feature without losing its page target.
alter table public.annual_reading_goals
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists goal_type text,
  add column if not exists target_value integer,
  add column if not exists book_id text references public.books(id) on delete cascade,
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists target_pages integer;

update public.annual_reading_goals
set id = gen_random_uuid()
where id is null;

update public.annual_reading_goals
set goal_type = 'pages',
    target_value = coalesce(target_value, target_pages)
where goal_type is null;

alter table public.annual_reading_goals
  alter column id set default gen_random_uuid(),
  alter column id set not null,
  alter column goal_type set not null;

alter table public.annual_reading_goals
  drop constraint if exists annual_reading_goals_pkey;

alter table public.annual_reading_goals
  add constraint annual_reading_goals_pkey primary key (id);

alter table public.annual_reading_goals
  drop column if exists target_pages;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'annual_reading_goals_type_check'
      and conrelid = 'public.annual_reading_goals'::regclass
  ) then
    alter table public.annual_reading_goals
      add constraint annual_reading_goals_type_check
      check (goal_type in ('books', 'pages', 'book', 'book_pages'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'annual_reading_goals_target_check'
      and conrelid = 'public.annual_reading_goals'::regclass
  ) then
    alter table public.annual_reading_goals
      add constraint annual_reading_goals_target_check
      check (
        (goal_type in ('books', 'pages') and target_value between 1 and 1000000 and book_id is null)
        or (goal_type = 'book' and target_value is null and book_id is not null)
        or (goal_type = 'book_pages' and target_value between 1 and 1000000 and book_id is not null)
      );
  end if;
end;
$$;

create index if not exists annual_reading_goals_year_idx
  on public.annual_reading_goals (year);
create index if not exists annual_reading_goals_book_idx
  on public.annual_reading_goals (book_id);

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

drop policy if exists "Library members can delete annual goals" on public.annual_reading_goals;
create policy "Library members can delete annual goals"
  on public.annual_reading_goals
  for delete to authenticated
  using (public.is_library_member());

grant select, insert, update, delete on public.annual_reading_goals to authenticated;
revoke all on public.annual_reading_goals from anon;
