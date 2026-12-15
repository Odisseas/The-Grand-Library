-- Add the manual wishlist override to an existing library.
-- Safe to run more than once.
alter table public.books
  add column if not exists wishlist_override boolean not null default false;
