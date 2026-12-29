# FG Human Resource

Web app for phones and tablets. HR registers employees and their faces, for a
face recognition attendance system.

**Built:** HR login, locations, employee details, consent, face registration,
time in / time out by face or PIN, attendance list with corrections.
**Not built yet:** hours, lateness, overtime and payroll reports.

## Attendance

HR opens **Devices** on a phone or tablet and chooses its location. That signs HR
out and leaves only the scan screen, until HR disconnects it. The browser forgets
the setup after 400 days at most, or when its site data is cleared.

- The time comes from the server and the location from the device's setup.
- Each scan asks for two head turns in a random order. This stops photos and makes
  recorded videos unlikely to work, but does not make cheating impossible.
- Matching limits are in `kiosk_identify`. Check them with real staff before payroll use.
- Records are never edited or deleted. HR cancels one, with a reason, and adds another.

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

- The scan runs on the phone or tablet. Photos are never uploaded or saved, only 128 numbers per view.
- The app cannot read those numbers back, even for HR (`supabase/migrations`).
- They are deleted when consent is withdrawn or the employee is set to inactive.
- A face that already belongs to another employee is refused.
- HR should be present during registration.
- The consent text in `lib/consent.ts` is a draft for the Data Protection Officer to review.
