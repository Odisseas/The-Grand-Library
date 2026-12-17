# The Grand Library — online edition (preparation build)

This converts the local PHP/JSON app into a static HTML/CSS/JavaScript app backed by Supabase. It keeps the existing visual design and book fields. PHP is no longer needed once deployed.

## Architecture
- **GitHub Pages:** serves the static front end (`index.html`, CSS and JS).
- **Supabase Auth:** individual email/password sign-ins.
- **Supabase Postgres:** shared books and library settings.
- **Row Level Security:** database access is limited to user IDs explicitly entered in `library_members`.

## Important security model
The website URL is public, but the library is not. The browser only contains the Supabase project URL and publishable/anon key. RLS checks that the signed-in user is in `library_members`. Never put a `service_role` or secret key in this project or in GitHub.

## Setup (when ready)
1. Create a Supabase project.
2. In Authentication settings, disable public sign-ups. Create the two email/password accounts yourself in the Supabase Dashboard (Authentication > Users).
3. Run `supabase/schema.sql` in SQL Editor.
4. Copy each user's UUID from Authentication > Users, then run this SQL with the real UUIDs:

   ```sql
   insert into public.library_members (user_id, display_name) values
     ('FIRST-USER-UUID', 'You'),
     ('SECOND-USER-UUID', 'Her');
   ```

5. Run `supabase/account_profiles.sql` to create the individual profile records and private avatar bucket. This backfills a profile for each authorised member.
6. Run `supabase/seed_initial_data.sql` once to import the current 31-book catalogue and settings.
7. Copy `assets/js/config.example.js` to `assets/js/config.js`. Add the Supabase Project URL and the **publishable** key (or legacy anon key) from Project Settings > API.
8. Push the contents of this folder to a GitHub repository. Enable GitHub Pages for the `main` branch / root folder.
9. Open the published URL and sign in from both devices.

## Current status
This is a preparation build, not yet deployed or connected to a live Supabase project. It cannot sign in until `config.js` is filled in and the Supabase SQL setup is completed. No account credentials or keys are included.

## Updating the taxonomy

For an existing live library, run `supabase/update_taxonomy.sql` in the Supabase SQL Editor. It expands the genre, subgenre and theme options while preserving custom settings and moving legacy fantasy genre labels into each affected book's subgenres. Do not rerun the initial seed just to update taxonomy; the seed is intended for initial setup.

## Persisting catalogue categories

For an existing live library, run `supabase/add_catalogue_categories.sql` in the Supabase SQL Editor. This adds a separate `catalogue_categories` array to each book; it does not add external labels to the curated genre, subgenre or theme options. The app stores the combined categories returned by Google Books and Open Library after a lookup completes. Empty lookup results do not erase previously saved categories.

Fresh installations get this column automatically from the updated `supabase/schema.sql`.

## Manual wishlist override

For an existing live library, run `supabase/add_wishlist_override.sql` in the Supabase SQL Editor. This adds the `wishlist_override` boolean used by the manual wishlist checkbox. When checked, it explicitly includes the book in the Wishlist regardless of ownership status or purchase priority. Fresh installations get the column from `supabase/schema.sql`.

## Notes
- The first version uses the existing JSON-shaped `library_settings` row to preserve the app's current genre/subgenre/theme options.
- Book records are shared. Both authorised users can add, edit and delete.
- Clicking a book row opens a details modal. It looks up cover art and catalogue metadata through Google Books and Open Library. Results are cached locally in each browser for 30 days. Online metadata does not overwrite personal book fields or notes; catalogue categories are stored separately in `books.catalogue_categories` after lookup.
- Supabase Free currently includes 500 MB database storage and 50,000 monthly active users, but free projects pause after one week of inactivity. Check current plan details before relying on it long-term.

## Persisting catalogue publication dates

For an existing live library, run `supabase/add_catalogue_publication.sql` in the Supabase SQL Editor. The app saves the publication date returned by Google Books/Open Library separately from the manually entered `publicationYear` field. The table shows the manual year when present, otherwise it falls back to the year extracted from the catalogue date. This keeps edition-specific catalogue metadata separate from your own library record.

Fresh installations get this column automatically from the updated `supabase/schema.sql`.


## Dashboard and reading history

The Dashboard presents current library totals, active reading progress, recent reading sessions and completed reads for the current year. Session-based figures use the recorded outcome and timestamps in reading_sessions.

Older closed sessions are marked unknown where their original outcome was not recorded. The app does not infer completion dates, reading streaks or historical page totals from incomplete records. Those metrics will only be introduced if the database can support them accurately.

## Reading-state integrity

For an existing live library, run `supabase/reading_state_integrity.sql` in the Supabase SQL Editor before deploying the matching application changes. It adds explicit reading-session outcomes, installs a transactional save function for the Add/Edit dialog, and validates edition page-count changes in PostgreSQL.

Existing closed sessions are retained with an `unknown` outcome because their historical completion/abandonment status cannot be inferred safely. New completed and abandoned sessions are recorded distinctly. The migration does not delete books, sessions, users, or settings.

The Add/Edit dialog continues to edit reading status and pages read; it now saves through `save_book_record()` so book changes and session history stay consistent. The edition page-count action uses `update_book_page_count()`, which rejects a page count below recorded progress.


## Optional interface sounds and cursor

The app includes the Soft Halo cursor and a small interaction sound manager. The ordinary click sound is Kenney's `bong_001.wav` (CC0) and is stored in `assets/audio/`.

The two selected Mixkit sounds are kept outside the public source repository in a private Supabase Storage bucket. To enable them:

1. Run `supabase/interaction_audio_storage.sql` in the Supabase SQL Editor.
2. In **Storage**, open the new private bucket `grand-library-audio`.
3. Upload the Mixkit WAV files into a folder named `sounds`, using these exact filenames:
   - `game-user-interface-tone.wav`
   - `negative-tone-interface-tap.wav`

The app creates short-lived signed URLs for authenticated users. If the files are not uploaded yet, those two sounds simply remain silent; the rest of the app continues to work.

Mixkit source: https://mixkit.co/free-sound-effects/interface/
Mixkit Sound Effects Free License: https://mixkit.co/license/#sfxFree


## Individual account profiles

For an existing live library, run `supabase/account_profiles.sql` in the Supabase SQL Editor after the two authorised users have been added to `library_members`. The migration creates a separate `profiles` table, backfills one profile per authorised member, and automatically creates profiles for members added later.

Profile rows are private to their owner. The browser may read its own profile and update only the display name, avatar path and preferences; it cannot create profiles, change ownership, or modify membership access. Email addresses and passwords remain managed by Supabase Auth.

The migration also creates a private `grand-library-avatars` Storage bucket. Avatar objects are restricted to the signed-in user's own UUID folder. It accepts JPEG, PNG and WebP files up to 3 MB; SVG and public avatar URLs are not used. The migration does not alter books, reading sessions, shared settings or existing audio storage.


## Reading progress analytics

Before using the reading-progress feature, run `supabase/reading_progress_tracking.sql` once in the existing Supabase project's SQL Editor. It creates a private, member-readable progress log and a database trigger that records positive page-progress updates from that point forward. Initial page positions and earlier reading activity are not backfilled or counted as new reading. The app loads Chart.js from jsDelivr for the dashboard activity chart and per-book progress timelines.

## Shared Dashboard customisation

For an existing live library, run `supabase/dashboard_preferences.sql` once in the Supabase SQL Editor. It creates one shared preference row for Dashboard module visibility. Both authorised library accounts see the same Dashboard layout; hiding a section never deletes its data, and all sections can be restored from **Customize dashboard**.
