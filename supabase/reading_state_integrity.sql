-- Reading-state integrity migration
-- Run once in Supabase SQL Editor against the existing project.
-- Existing closed sessions are retained with outcome='unknown'; no history is invented.

alter table public.reading_sessions
  add column if not exists outcome text;

update public.reading_sessions
set outcome = 'unknown'
where completed_at is not null
  and outcome is null;

alter table public.reading_sessions
  drop constraint if exists reading_sessions_outcome_check;

alter table public.reading_sessions
  add constraint reading_sessions_outcome_check
  check (outcome is null or outcome in ('completed', 'abandoned', 'unknown'));

-- Existing reading RPCs continue to close sessions through completed_at.
-- Treat those closures as completed unless a caller explicitly marks them abandoned.
create or replace function public.set_reading_session_outcome()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.completed_at is null and new.completed_at is not null and new.outcome is null then
    new.outcome := 'completed';
  end if;
  return new;
end;
$$;

drop trigger if exists reading_sessions_set_outcome on public.reading_sessions;
create trigger reading_sessions_set_outcome
before update on public.reading_sessions
for each row execute function public.set_reading_session_outcome();

-- One transactional save path for the Add/Edit dialog.
create or replace function public.save_book_record(p_book jsonb)
returns public.books
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_book public.books;
  v_existing public.books;
  v_id text;
  v_status text;
  v_pages text;
  v_total_pages integer;
  v_pages_read integer;
  v_session_started_at timestamptz;
  v_has_open_session boolean;
  v_is_new boolean := false;
begin
  if p_book is null or jsonb_typeof(p_book) <> 'object' then
    raise exception 'A valid book record is required.';
  end if;

  v_id := nullif(p_book->>'id', '');
  v_status := coalesce(nullif(trim(p_book->>'readingStatus'), ''), 'Not Started');
  v_pages := coalesce(trim(p_book->>'pages'), '');
  v_pages_read := coalesce(nullif(p_book->>'pages_read', '')::integer, 0);

  if v_pages_read < 0 then
    raise exception 'Pages read must be a non-negative whole number.';
  end if;

  if v_pages <> '' then
    if v_pages !~ '^[0-9]+$' or v_pages::numeric < 1 or v_pages::numeric > 2147483647 then
      raise exception 'Total pages must be a positive whole number.';
    end if;
    v_total_pages := v_pages::integer;
    if v_pages_read > v_total_pages then
      raise exception 'Pages read (%) cannot exceed the edition page count (%).', v_pages_read, v_total_pages;
    end if;
  end if;

  if v_id is not null then
    select * into v_existing
    from public.books
    where id = v_id
    for update;
  end if;

  v_is_new := v_existing.id is null;

  if v_is_new then
    insert into public.books (
      title, author, series, "bookNumber", genre, subgenres, themes,
      "publicationYear", pages, "readingStatus", "ownershipStatus",
      "purchasePriority", rating, notes, wishlist_override, pages_read
    ) values (
      coalesce(p_book->>'title', ''),
      coalesce(p_book->>'author', ''),
      coalesce(p_book->>'series', ''),
      coalesce(p_book->>'bookNumber', ''),
      coalesce(p_book->>'genre', ''),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_book->'subgenres', '[]'::jsonb))), '{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_book->'themes', '[]'::jsonb))), '{}'),
      coalesce(p_book->>'publicationYear', ''),
      v_pages,
      v_status,
      coalesce(p_book->>'ownershipStatus', 'Unknown / Verify'),
      coalesce(p_book->>'purchasePriority', 'Medium'),
      coalesce(p_book->>'rating', ''),
      coalesce(p_book->>'notes', ''),
      coalesce((p_book->>'wishlist_override')::boolean, false),
      v_pages_read
    )
    returning * into v_book;
  else
    update public.books set
      title = coalesce(p_book->>'title', ''),
      author = coalesce(p_book->>'author', ''),
      series = coalesce(p_book->>'series', ''),
      "bookNumber" = coalesce(p_book->>'bookNumber', ''),
      genre = coalesce(p_book->>'genre', ''),
      subgenres = coalesce(array(select jsonb_array_elements_text(coalesce(p_book->'subgenres', '[]'::jsonb))), '{}'),
      themes = coalesce(array(select jsonb_array_elements_text(coalesce(p_book->'themes', '[]'::jsonb))), '{}'),
      "publicationYear" = coalesce(p_book->>'publicationYear', ''),
      pages = v_pages,
      "readingStatus" = v_status,
      "ownershipStatus" = coalesce(p_book->>'ownershipStatus', 'Unknown / Verify'),
      "purchasePriority" = coalesce(p_book->>'purchasePriority', 'Medium'),
      rating = coalesce(p_book->>'rating', ''),
      notes = coalesce(p_book->>'notes', ''),
      wishlist_override = coalesce((p_book->>'wishlist_override')::boolean, false),
      pages_read = v_pages_read
    where id = v_id
    returning * into v_book;
  end if;

  select exists (
    select 1 from public.reading_sessions
    where book_id = v_book.id and completed_at is null
  ) into v_has_open_session;

  if v_status = 'Not Started' then
    update public.reading_sessions
    set completed_at = now(), outcome = 'abandoned'
    where book_id = v_book.id and completed_at is null;
    update public.books
    set pages_read = 0, reading_started_at = null,
        progress_updated_at = now(), completed_at = null
    where id = v_book.id
    returning * into v_book;

  elsif v_status = 'DNF' then
    update public.reading_sessions
    set completed_at = now(), outcome = 'abandoned'
    where book_id = v_book.id and completed_at is null;
    update public.books
    set reading_started_at = null, progress_updated_at = now(), completed_at = null
    where id = v_book.id
    returning * into v_book;

  elsif v_status in ('Currently Reading', 'Re-reading') then
    if not v_has_open_session then
      insert into public.reading_sessions (book_id, started_by)
      values (v_book.id, auth.uid())
      returning started_at into v_session_started_at;
    else
      select started_at into v_session_started_at
      from public.reading_sessions
      where book_id = v_book.id and completed_at is null
      order by started_at desc limit 1;
    end if;

    update public.books
    set "readingStatus" = 'Currently Reading',
        pages_read = case
          when not v_is_new
            and v_existing."readingStatus" = 'Completed'
            and v_pages_read = coalesce(v_existing.pages_read, 0)
          then 0
          else pages_read
        end,
        reading_started_at = v_session_started_at,
        progress_updated_at = now(), completed_at = null
    where id = v_book.id
    returning * into v_book;

  elsif v_status = 'Completed' then
    if not v_has_open_session
       and (v_is_new or v_existing."readingStatus" <> 'Completed') then
      insert into public.reading_sessions (book_id, started_by)
      values (v_book.id, auth.uid())
      returning started_at into v_session_started_at;
    elsif v_has_open_session then
      select started_at into v_session_started_at
      from public.reading_sessions
      where book_id = v_book.id and completed_at is null
      order by started_at desc limit 1;
    end if;

    update public.reading_sessions
    set completed_at = now(), outcome = 'completed'
    where book_id = v_book.id and completed_at is null;

    update public.books
    set pages_read = coalesce(v_total_pages, pages_read),
        reading_started_at = coalesce(v_session_started_at, reading_started_at),
        progress_updated_at = case
          when v_is_new or v_existing."readingStatus" <> 'Completed' then now()
          else progress_updated_at
        end,
        completed_at = case
          when v_is_new or v_existing."readingStatus" <> 'Completed' then now()
          else coalesce(completed_at, now())
        end
    where id = v_book.id
    returning * into v_book;

  elsif v_status = 'On Hold' then
    if not v_has_open_session then
      insert into public.reading_sessions (book_id, started_by)
      values (v_book.id, auth.uid())
      returning started_at into v_session_started_at;
    else
      select started_at into v_session_started_at
      from public.reading_sessions
      where book_id = v_book.id and completed_at is null
      order by started_at desc limit 1;
    end if;

    update public.books
    set pages_read = case
          when not v_is_new
            and v_existing."readingStatus" = 'Completed'
            and v_pages_read = coalesce(v_existing.pages_read, 0)
          then 0
          else pages_read
        end,
        reading_started_at = v_session_started_at,
        progress_updated_at = now(), completed_at = null
    where id = v_book.id
    returning * into v_book;
  else
    update public.reading_sessions
    set completed_at = now(), outcome = 'unknown'
    where book_id = v_book.id and completed_at is null;

    update public.books
    set reading_started_at = null, progress_updated_at = now(), completed_at = null
    where id = v_book.id
    returning * into v_book;
  end if;

  return v_book;
end;
$$;

revoke all on function public.save_book_record(jsonb) from public;
grant execute on function public.save_book_record(jsonb) to authenticated;

-- Enforce the edition/progress invariant even if a future client writes directly to books.
create or replace function public.validate_book_page_progress()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $
declare
  v_total numeric;
begin
  if coalesce(new.pages_read, 0) < 0 then
    raise exception 'Pages read must be a non-negative whole number.';
  end if;

  if coalesce(trim(new.pages), '') <> '' then
    if trim(new.pages) !~ '^[0-9]+
  p_book_id text,
  p_page_count integer
)
returns public.books
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_book public.books;
begin
  if p_page_count is null or p_page_count < 1 then
    raise exception 'Total pages must be a positive whole number.';
  end if;

  select * into v_book
  from public.books
  where id = p_book_id
  for update;

  if not found then
    raise exception 'Book not found.';
  end if;

  if coalesce(v_book.pages_read, 0) > p_page_count then
    raise exception 'The new edition page count (%) is lower than the current reading progress (%). Review the edition or reading progress before saving.',
      p_page_count, v_book.pages_read;
  end if;

  update public.books
  set pages = p_page_count::text
  where id = p_book_id
  returning * into v_book;

  return v_book;
end;
$$;

revoke all on function public.update_book_page_count(text, integer) from public;
grant execute on function public.update_book_page_count(text, integer) to authenticated;
 or trim(new.pages)::numeric < 1 then
      raise exception 'Total pages must be a positive whole number.';
    end if;

    v_total := trim(new.pages)::numeric;
    if coalesce(new.pages_read, 0) > v_total then
      raise exception 'Pages read (%) cannot exceed the edition page count (%).',
        new.pages_read, v_total;
    end if;
  end if;

  return new;
end;
$;

drop trigger if exists books_validate_page_progress on public.books;
create trigger books_validate_page_progress
before insert or update of pages, pages_read on public.books
for each row execute function public.validate_book_page_progress();

-- Server-side edition page-count validation, shared by every caller.
create or replace function public.update_book_page_count(
  p_book_id text,
  p_page_count integer
)
returns public.books
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_book public.books;
begin
  if p_page_count is null or p_page_count < 1 then
    raise exception 'Total pages must be a positive whole number.';
  end if;

  select * into v_book
  from public.books
  where id = p_book_id
  for update;

  if not found then
    raise exception 'Book not found.';
  end if;

  if coalesce(v_book.pages_read, 0) > p_page_count then
    raise exception 'The new edition page count (%) is lower than the current reading progress (%). Review the edition or reading progress before saving.',
      p_page_count, v_book.pages_read;
  end if;

  update public.books
  set pages = p_page_count::text
  where id = p_book_id
  returning * into v_book;

  return v_book;
end;
$$;

revoke all on function public.update_book_page_count(text, integer) from public;
grant execute on function public.update_book_page_count(text, integer) to authenticated;
