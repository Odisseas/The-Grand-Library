-- Preserve raw categories returned by Google Books and Open Library.
-- Safe to run on an existing library; existing book records are unchanged.
alter table public.books
  add column if not exists catalogue_categories text[] not null default '{}';
