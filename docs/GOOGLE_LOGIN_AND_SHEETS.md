# Google login and Google Sheets mirror

The production dashboard is `https://thekshatriya96.github.io/WorkoutDashboard/`.

The login is restricted in both the browser and the database policies to `swaraje.maratha@gmail.com`. The browser stores the Supabase access and refresh session in IndexedDB. It remains signed in across browser restarts until the dashboard's Logout button is used. Logging out of Gmail in another tab does not revoke the Supabase session.

## 1. Apply the database migration

In Supabase, open SQL Editor and run:

```text
supabase/migrations/20261208_google_account_allowlist.sql
```

This replaces the existing Row Level Security policies with policies that require both the matching Supabase user ID and the allowed email claim.

## 2. Enable Google in Supabase

1. In Supabase, open Authentication > Providers > Google.
2. Copy the callback URL shown there. It has the form `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
3. In Google Cloud Console, configure the OAuth consent screen.
4. Create an OAuth client of type Web application.
5. Add the exact Supabase callback URL as an authorized redirect URI.
6. Paste the Google Client ID and Client Secret into the Supabase Google provider and enable it.
7. In Supabase Authentication > URL Configuration set:
   - Site URL: `https://thekshatriya96.github.io/WorkoutDashboard/`
   - Redirect URL: `https://thekshatriya96.github.io/WorkoutDashboard/`

The GitHub Pages app already receives the public Supabase URL and publishable key from repository secrets. Never put the Google client secret or Supabase service-role key in frontend code or GitHub.

## 3. Turn on the Google Sheets mirror

Open the `Workout Progress` spreadsheet, then Extensions > Apps Script.

1. Replace the editor contents with `google-sheets-sync/Code.gs` from this repository.
2. Open Project Settings > Script Properties.
3. Add these properties:

| Property | Value |
|---|---|
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | The secret service-role key from Supabase |
| `WORKOUT_USER_EMAIL` | `swaraje.maratha@gmail.com` |
| `SPREADSHEET_ID` | `17OhVLzhgTqZMNqrt9pXvrgXzdiyszles4v0GA442130` |

4. Select `setupWorkoutSync` and click Run.
5. Approve the Google permissions prompt.

The script performs an initial refresh and installs a five-minute trigger. It rewrites only the data rows in Sessions, Sets and Weight, leaving headers, formatting and Summary formulas intact. Supabase is the source of truth; editing the Sheet does not write changes back to the dashboard.

The service-role key bypasses Row Level Security. Keep the Apps Script private and never paste that key into the dashboard, GitHub, chat screenshots or a shared Sheet cell.
