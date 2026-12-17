-- The Grand Library — individual account profiles and private avatars.
-- Run after schema.sql and after the authorised users have been added to library_members.
-- Safe to run again. Does not modify books, reading sessions, settings or memberships.

begin;

create table if not exists public.profiles (
  user_id uuid primary key
    references public.library_members(user_id) on delete cascade,
  display_name text not null default 'Reader',
  avatar_path text,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_valid
    check (
      char_length(btrim(display_name)) between 1 and 60
    ),
  constraint profiles_preferences_object
    check (jsonb_typeof(preferences) = 'object'),
  constraint profiles_avatar_path_owned
    check (
      avatar_path is null
      or avatar_path = user_id::text || '/avatar.webp'
    )
);

-- A profile is private to its owner. Clients cannot create/delete profiles
-- or change the profile's user_id. They may only update their own fields.
alter table public.profiles enable row level security;

revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path, preferences)
  on public.profiles to authenticated;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Backfill the two existing authorised accounts. Existing membership names
-- are used as the initial profile names; users can edit them later.
insert into public.profiles (user_id, display_name)
select
  user_id,
  coalesce(nullif(left(btrim(display_name), 60), ''), 'Reader')
from public.library_members
on conflict (user_id) do nothing;

create or replace function public.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row
execute function public.set_profile_updated_at();

-- Future authorised members receive a profile automatically. This trigger
-- does not grant users permission to add themselves to library_members.
create or replace function public.create_profile_for_library_member()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.user_id,
    coalesce(nullif(left(btrim(new.display_name), 60), ''), 'Reader')
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.create_profile_for_library_member()
  from public, anon, authenticated;

drop trigger if exists library_members_create_profile on public.library_members;
create trigger library_members_create_profile
after insert on public.library_members
for each row
execute function public.create_profile_for_library_member();

-- Private avatar storage. Each account owns exactly one predictable object
-- path: <auth-user-uuid>/avatar.webp. SVG is deliberately not accepted.
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'grand-library-avatars',
  'grand-library-avatars',
  false,
  3145728,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Users can read their own Grand Library avatar" on storage.objects;
create policy "Users can read their own Grand Library avatar"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'grand-library-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can upload their own Grand Library avatar" on storage.objects;
create policy "Users can upload their own Grand Library avatar"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'grand-library-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can replace their own Grand Library avatar" on storage.objects;
create policy "Users can replace their own Grand Library avatar"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'grand-library-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'grand-library-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can delete their own Grand Library avatar" on storage.objects;
create policy "Users can delete their own Grand Library avatar"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'grand-library-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
