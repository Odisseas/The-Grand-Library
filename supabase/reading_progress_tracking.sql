-- Historical reading-progress tracking for The Grand Library.
-- Run once in Supabase SQL Editor after the existing reading-state migrations.
-- This records only positive progress changes from this point forward.
-- No historical activity is fabricated.

create table if not exists public.reading_progress_logs (
  id uuid primary key default gen_random_uuid(),
  book_id text not null references public.books(id) on delete cascade,
  reading_session_id text,
  pages_before integer not null,
  pages_after integer not null,
  pages_delta integer not null check (pages_delta > 0),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint reading_progress_logs_page_order_check
    check (pages_after > pages_before and pages_delta = pages_after - pages_before)
);

create index if not exists reading_progress_logs_created_at_idx
  on public.reading_progress_logs (created_at);
create index if not exists reading_progress_logs_book_created_at_idx
  on public.reading_progress_logs (book_id, created_at);

alter table public.reading_progress_logs enable row level security;

drop policy if exists "Library members can read progress logs" on public.reading_progress_logs;
create policy "Library members can read progress logs"
  on public.reading_progress_logs
  for select to authenticated
  using (public.is_library_member());

grant select on public.reading_progress_logs to authenticated;
revoke all on public.reading_progress_logs from anon;

create or replace function public.log_book_reading_progress()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_before integer := 0;
  v_after integer := 0;
  v_session_id text;
begin
  if tg_op = 'UPDATE' then
    v_before := coalesce(old.pages_read, 0);
  end if;

  v_after := coalesce(new.pages_read, 0);

  -- Page-count edits, resets, and backwards corrections are not reading activity.
  if v_after <= v_before then
    return new;
  end if;

  -- Associate the update with the active session; if it was just closed,
  -- retain the most recent session for this book.
  select id::text
    into v_session_id
  from public.reading_sessions
  where book_id = new.id
  order by (completed_at is null) desc, started_at desc
  limit 1;

  insert into public.reading_progress_logs (
    book_id, reading_session_id, pages_before, pages_after,
    pages_delta, updated_by
  ) values (
    new.id, v_session_id, v_before, v_after,
    v_after - v_before, auth.uid()
  );

  return new;
end;
$$;

revoke all on function public.log_book_reading_progress() from public;

drop trigger if exists books_log_initial_reading_progress on public.books;
create trigger books_log_initial_reading_progress
  after insert on public.books
  for each row execute function public.log_book_reading_progress();

drop trigger if exists books_log_reading_progress on public.books;
create trigger books_log_reading_progress
  after update of pages_read on public.books
  for each row
  when (new.pages_read is distinct from old.pages_read)
  execute function public.log_book_reading_progress();
