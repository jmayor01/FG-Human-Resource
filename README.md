# FG Human Resource

Web app for phones and tablets. Staff register employees and their faces, for a
face recognition attendance system.

**Built:** staff logins with roles, locations, employee details, consent, face registration,
time in / time out by face or approval PIN, attendance list with corrections.
**Not built yet:** hours, lateness, overtime and payroll reports.

## Roles

| | Super Admin | HR | Manager |
|---|---|---|---|
| Create users | HR, Manager | Manager | - |
| Register employees and faces | yes | yes | yes |
| Create an approval PIN | yes | yes | yes |
| See attendance | yes | yes | yes |
| Correct attendance, stores, devices | yes | yes | - |

The database enforces these (`private.can_manage`, `private.is_hr`, `private.is_staff`).
New users get a temporary password that they must change. Users are turned off, not deleted.

**Approval PIN:** for when the camera can't recognise an employee. Staff create a 6 digit PIN
under **My profile** and type it on the attendance device with the employee number and a reason.
It works once, for 10 minutes. The record keeps who approved it and why. Five wrong PINs lock
PIN entry on that device for 15 minutes.

## Attendance

HR opens **Stores** on a phone or tablet and taps **Use this phone here**. That signs HR
out, and from then on the app opens on the scan screen, until HR disconnects it.
Opening the scan screen also signs out any staff member who forgot to. The browser forgets
the setup after 400 days at most, or when its site data is cleared.

- The time comes from the server and the location from the device's setup.
- The name appears as soon as the face is recognised. One head turn, to a random side,
  must follow before time in or time out. After a failed scan it asks for two. The turn is
  followed frame by frame, so swapping one photo for another is refused. A video that
  happens to turn the right way could still pass.
- Matching limits are in `kiosk_identify`. Check them with real staff before payroll use.
- Records are never edited or deleted. HR cancels one, with a reason, and adds another.

## Setup

1. Create a Supabase project and run every file in `supabase/migrations` in its SQL editor.
2. In Supabase, turn off public sign-ups (Authentication > Sign In / Providers).
3. Add the first super admin under Authentication > Users, then allow them in the SQL editor.
   They create everyone else in the app, under Users.

   ```sql
   insert into public.staff (user_id, full_name, role)
   select id, 'Full Name', 'super_admin' from auth.users where email = 'admin@example.com';
   ```

4. Import this repository in Vercel and set the three variables in `.env.example`.

`vercel.json` runs the app in Singapore, next to the database. If the database is ever in another
region, change it to match, or every tap becomes slow.

To run locally, copy `.env.example` to `.env.local`, fill it in, then `npm install` and `npm run dev`.
Cameras only work on `https` addresses or `localhost`.

## Face data

- The scan runs on the phone or tablet. Photos are never uploaded or saved, only 128 numbers per view.
- The app cannot read those numbers back, even for HR (`supabase/migrations`).
- They are deleted when consent is withdrawn or the employee is set to inactive.
- Faces registered on one device work on every device. If a camera struggles with someone,
  open them on that phone and use **Add scan from this phone**.
- A face that already belongs to another employee is refused.
- Staff should be present during registration.
- The consent text in `lib/consent.ts` is a draft for the Data Protection Officer to review.
