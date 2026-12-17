-- Store publication dates returned by external book catalogues.
-- Safe to run more than once.
alter table public.books
  add column if not exists catalogue_published_date text not null default '';
