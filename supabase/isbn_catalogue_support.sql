-- Store the exact ISBN attached to each library edition.
-- The wrapper keeps the existing transactional reading-state save logic intact.
begin;

alter table public.books
  add column if not exists isbn text not null default '';

create or replace function public.save_book_record_with_isbn(p_book jsonb)
returns public.books
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_book public.books;
begin
  v_book := public.save_book_record(p_book);

  update public.books
  set isbn = coalesce(nullif(trim(p_book->>'isbn'), ''), '')
  where id = v_book.id
  returning * into v_book;

  return v_book;
end;
$$;

revoke all on function public.save_book_record_with_isbn(jsonb) from public;
grant execute on function public.save_book_record_with_isbn(jsonb) to authenticated;

commit;
