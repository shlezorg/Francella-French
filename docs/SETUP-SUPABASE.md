# Turning on student login (Supabase setup)

The public site works on its own, but student accounts, the student portal and
the teacher admin dashboard need a Supabase project. Until one is connected,
`/app/` shows "Student login opens soon" with a WhatsApp button.

Everything below is done in the Supabase website. No command line is needed.
It takes about 20 minutes.

## 1. Create the project

1. Sign up at [supabase.com](https://supabase.com) and create a **new project**.
2. Name it `francella`, choose the region closest to Sri Lanka (South Asia,
   Mumbai) and keep the database password somewhere safe.
3. The Free plan is enough to start. Note that free projects pause after a week
   with no activity and have no backups; move to Pro before real students rely on it.

## 2. Create the tables and security rules

1. Open **SQL Editor** and start a new query.
2. Paste the whole of `supabase/migrations/20261215000100_core_schema.sql` and press **Run**.
3. Start another query, paste `supabase/migrations/20261215000200_functions_storage_catalogue.sql` and press **Run**.
4. Start another query, paste `supabase/migrations/20261215000300_explicit_grants.sql` and press **Run**.
   New Supabase projects don't give the website's roles access to tables by
   default. Without this step sign-in works but every page fails with
   "permission denied for table enrolments" (or profiles).

This creates the six courses, the private storage buckets for lesson videos and
handed-in work, and the row level security rules that keep each student's
records private. Do **not** load the demo data into this project.

## 3. Tell Supabase where the site lives

Open **Authentication → URL Configuration**:

- **Site URL:** `https://shlezorg.github.io/Francella-French/app/`
- **Redirect URLs:** add `https://shlezorg.github.io/Francella-French/**`

Confirmation and password reset links only work for addresses listed here.

## 4. Emails (sign-up confirmation and password reset)

Supabase's built-in email sender is for testing only: it sends to members of
your Supabase team and only a few emails an hour. For real students, pick one:

- **Recommended:** connect an email provider under **Authentication → Emails →
  SMTP Settings** (Brevo, Resend and others have free tiers). Keep
  "Confirm email" on.
- **Soft launch:** turn off "Confirm email" under **Authentication → Sign In /
  Providers → Email**, so students can sign in straight away. Lochana still
  approves every course request, but password reset emails will still need SMTP.

Also set the minimum password length to **8** on the same Email provider page.

## 5. Connect the website

Open **Project Settings → API Keys** and copy:

- the **Project URL** (looks like `https://abcd1234.supabase.co`)
- the **publishable key** (`sb_publishable_…`), or the legacy **anon** key

These two values are public by design and go in `assets/js/config.js`:

```js
window.FRANCELLA_CONFIG = {
  supabaseUrl: 'https://abcd1234.supabase.co',
  supabaseAnonKey: 'sb_publishable_…',
  environment: 'production',
};
```

Never share or commit the **secret** or **service_role** key.

## 6. Make Lochana the teacher

1. Lochana creates an account at
   `https://shlezorg.github.io/Francella-French/app/#/signup` with her own email.
2. In **SQL Editor**, run (with her email):

   ```sql
   update public.profiles set role = 'teacher'
   where id = (select id from auth.users where email = 'her-email@example.com');
   ```

3. From then on she opens the admin panel at
   `https://shlezorg.github.io/Francella-French/admin/` (bookmark it). It asks
   her to sign in, then opens the dashboard. Signing in at **Student login**
   also takes her there.

New accounts are always created as students; only this SQL step (or
`npm run make-teacher`) can make someone a teacher.
