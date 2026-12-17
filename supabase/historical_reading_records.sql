-- Historical reading records for books completed before The Grand Library existed.
-- These records deliberately do not create reading sessions or page-progress activity.
-- Run once in Supabase SQL Editor.

create table if not exists public.historical_reading_records (
  id uuid primary key default gen_random_uuid(),
  book_id text not null references public.books(id) on delete cascade,
  completed_on date not null,
  date_precision text not null check (date_precision in ('year', 'month', 'day')),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint historical_reading_records_date_precision_check check (
    (date_precision = 'year' and extract(month from completed_on) = 1 and extract(day from completed_on) = 1)
    or (date_precision = 'month' and extract(day from completed_on) = 1)
    or date_precision = 'day'
  ),
  constraint historical_reading_records_not_future check (completed_on <= current_date)
);

create index if not exists historical_reading_records_book_date_idx
  on public.historical_reading_records (book_id, completed_on desc);

create index if not exists historical_reading_records_date_idx
  on public.historical_reading_records (completed_on desc);

alter table public.historical_reading_records enable row level security;

drop policy if exists "Library members can read historical reading records" on public.historical_reading_records;
create policy "Library members can read historical reading records"
  on public.historical_reading_records
  for select to authenticated
  using (public.is_library_member());

drop policy if exists "Library members can add historical reading records" on public.historical_reading_records;
create policy "Library members can add historical reading records"
  on public.historical_reading_records
  for insert to authenticated
  with check (public.is_library_member());

drop policy if exists "Library members can delete historical reading records" on public.historical_reading_records;
create policy "Library members can delete historical reading records"
  on public.historical_reading_records
  for delete to authenticated
  using (public.is_library_member());

grant select, insert, delete on public.historical_reading_records to authenticated;
revoke all on public.historical_reading_records from anon;
