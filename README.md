# FG Human Resource

Web app for phones and tablets. HR registers employees and their faces, for a
face recognition attendance system.

**Built:** HR login, locations, employee details, consent, guided face scan,
withdrawing consent.
**Not built yet:** time in / time out on the shared tablets, payroll reports.

## Setup

1. Create a Supabase project and run every file in `supabase/migrations` in its SQL editor.
2. In Supabase, turn off public sign-ups (Authentication > Sign In / Providers).
3. Add each HR user under Authentication > Users, then allow them in the SQL editor:

   ```sql
   insert into public.hr_users (user_id)
   select id from auth.users where email = 'hr@example.com';
   ```

4. Import this repository in Vercel and set the two variables in `.env.example`.

To run locally, copy `.env.example` to `.env.local`, fill it in, then `npm install` and `npm run dev`.
Cameras only work on `https` addresses or `localhost`.

## Face data

- The scan runs on the tablet. Photos are never uploaded or saved, only 128 numbers per view.
- The app cannot read those numbers back, even for HR (`supabase/migrations`).
- They are deleted when consent is withdrawn or the employee is set to inactive.
- Turning the head rules out a still photo, not a video. HR should be present during registration.
  Attendance scans, where nobody is watching, need a stronger check before they feed payroll.
- The consent text in `lib/consent.ts` is a draft for the Data Protection Officer to review.
