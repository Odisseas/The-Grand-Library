-- Shared visibility preferences for Dashboard modules.
-- Run once in the existing Supabase project's SQL Editor.

begin;

create table if not exists public.library_dashboard_preferences (
  id smallint primary key check (id = 1),
  preferences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint library_dashboard_preferences_object
    check (jsonb_typeof(preferences) = 'object')
);

insert into public.library_dashboard_preferences (id, preferences)
values (1, '{}'::jsonb)
on conflict (id) do nothing;

alter table public.library_dashboard_preferences enable row level security;

revoke all on public.library_dashboard_preferences from public, anon, authenticated;
grant select on public.library_dashboard_preferences to authenticated;
grant update (preferences) on public.library_dashboard_preferences to authenticated;

drop policy if exists "Library members can read Dashboard preferences" on public.library_dashboard_preferences;
create policy "Library members can read Dashboard preferences"
  on public.library_dashboard_preferences
  for select to authenticated
  using (public.is_library_member());

drop policy if exists "Library members can update Dashboard preferences" on public.library_dashboard_preferences;
create policy "Library members can update Dashboard preferences"
  on public.library_dashboard_preferences
  for update to authenticated
  using (public.is_library_member())
  with check (public.is_library_member());

drop trigger if exists library_dashboard_preferences_set_updated_at on public.library_dashboard_preferences;
create trigger library_dashboard_preferences_set_updated_at
  before update on public.library_dashboard_preferences
  for each row execute function public.set_updated_at();

commit;
