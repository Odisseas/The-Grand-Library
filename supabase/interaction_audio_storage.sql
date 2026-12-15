-- Private storage for the two selected Mixkit interface sounds.
-- The files are served to signed-in library users as part of the application.
-- Do not commit the Mixkit audio files to the public GitHub repository.

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'grand-library-audio',
  'grand-library-audio',
  false,
  2097152,
  array['audio/wav', 'audio/x-wav', 'audio/mpeg']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = array['audio/wav', 'audio/x-wav', 'audio/mpeg'];

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Authenticated users can read Grand Library UI sounds'
  ) then
    execute $policy$
      create policy "Authenticated users can read Grand Library UI sounds"
      on storage.objects
      for select
      to authenticated
      using (bucket_id = 'grand-library-audio')
    $policy$;
  end if;
end
$$;
