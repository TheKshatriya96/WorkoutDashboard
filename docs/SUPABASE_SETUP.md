# Supabase setup

The dashboard works fully without Supabase. Add Supabase only when you want cross-device sync.

## 1. Create the project

1. Create a Supabase project.
2. Open the SQL editor.
3. Run `supabase/schema.sql`.
4. Confirm Row Level Security is enabled on every personal-data table.

## 2. Add frontend-safe config

Copy:

```text
assets/js/config.example.js
```

to:

```text
assets/js/config.js
```

Fill in your project URL and public anon key:

```js
window.SUPABASE_CONFIG = {
  url: 'https://YOUR_PROJECT_REF.supabase.co',
  anonKey: 'YOUR_PUBLIC_ANON_KEY'
};
```

The anon key is safe to ship in frontend code only because Row Level Security requires both the matching user ID and the allowed Gmail claim. Never put a service-role key, GitHub token, database password or Google client secret in this project.

## 3. Authentication

The app uses Google OAuth for `swaraje.maratha@gmail.com`, with an email magic-link fallback. Follow `GOOGLE_LOGIN_AND_SHEETS.md` to configure the Google provider, production redirect URL and database-policy migration. The dashboard remains usable locally if you are logged out or offline.

## 4. Sync behavior

- Workout sessions, set logs and weight logs are stored in IndexedDB first.
- Each local write also enters `syncQueue`.
- When online and authenticated, pending queue items are upserted to Supabase.
- Custom audio files stay local and are not synced.
- The Supabase access and refresh session is stored in IndexedDB and survives browser restarts until dashboard Logout.
- Sync status is shown as Local only, Supabase ready, Syncing, Synced, Offline or Sync error.
- Google Sheets is a read-only mirror of Supabase; it is refreshed by the private Apps Script in `google-sheets-sync/Code.gs`.
