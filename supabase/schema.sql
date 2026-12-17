-- The Grand Library — Supabase schema
-- Run once in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.library_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

-- SECURITY DEFINER avoids recursive RLS evaluation when policies check membership.
create or replace function public.is_library_member()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.library_members where user_id = auth.uid());
$$;
revoke all on function public.is_library_member() from public;
grant execute on function public.is_library_member() to authenticated;

create table if not exists public.books (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  author text not null default '',
  series text not null default '',
  "bookNumber" text not null default '',
  genre text not null default '',
  subgenres text[] not null default '{}',
  themes text[] not null default '{}',
  catalogue_categories text[] not null default '{}',
  "publicationYear" text not null default '',
  catalogue_published_date text not null default '',
  pages text not null default '',
  "readingStatus" text not null default 'Not Started',
  "ownershipStatus" text not null default 'Unknown / Verify',
  "purchasePriority" text not null default 'Medium',
  wishlist_override boolean not null default false,
  rating text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.library_settings (
  id integer primary key check (id = 1),
  settings jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists books_set_updated_at on public.books;
create trigger books_set_updated_at before update on public.books
for each row execute function public.set_updated_at();
drop trigger if exists library_settings_set_updated_at on public.library_settings;
create trigger library_settings_set_updated_at before update on public.library_settings
for each row execute function public.set_updated_at();

grant select on public.library_members to authenticated;
grant select, insert, update, delete on public.books to authenticated;
grant select on public.library_settings to authenticated;
revoke all on public.library_members, public.books, public.library_settings from anon;

alter table public.library_members enable row level security;
alter table public.books enable row level security;
alter table public.library_settings enable row level security;

drop policy if exists "Members can see their own membership" on public.library_members;
create policy "Members can see their own membership" on public.library_members
for select to authenticated using (user_id = auth.uid());

drop policy if exists "Library members can read books" on public.books;
create policy "Library members can read books" on public.books
for select to authenticated using (public.is_library_member());
drop policy if exists "Library members can add books" on public.books;
create policy "Library members can add books" on public.books
for insert to authenticated with check (public.is_library_member());
drop policy if exists "Library members can edit books" on public.books;
create policy "Library members can edit books" on public.books
for update to authenticated using (public.is_library_member()) with check (public.is_library_member());
drop policy if exists "Library members can delete books" on public.books;
create policy "Library members can delete books" on public.books
for delete to authenticated using (public.is_library_member());

drop policy if exists "Library members can read settings" on public.library_settings;
create policy "Library members can read settings" on public.library_settings
for select to authenticated using (public.is_library_member());
-- Settings are seeded/maintained by the project owner in the Supabase SQL editor.

-- Do not add a public INSERT policy to library_members. Add the two approved
-- user UUIDs manually after creating their Auth accounts (instructions in README).
