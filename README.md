# FG Human Resource

Web app for phones and tablets. Staff register employees and their faces, for a
face recognition attendance system.

**Built:** staff logins with roles, locations, employee details, consent, face registration,
time in / time out by face or approval PIN, attendance list with corrections, hours report, hourly wages, basic and holiday pay, and SSS, PhilHealth and
Pag-IBIG details.
Payroll: payslips, cash advances, monthly contributions and 13th month pay.
**Not built yet:** work schedules, and lateness, breaks and leave worked out from them.

## Roles

| | Super Admin | HR | Manager |
|---|---|---|---|
| Create and manage users | Super Admin, HR, Manager | Manager | - |
| Register employees and faces | yes | yes | yes |
| Create an approval PIN | yes | yes | yes |
| See attendance and reports | yes | yes | yes |
| Correct attendance, stores, devices | yes | yes | - |
| See and change wages, benefits, holidays and pay | yes | yes | - |

The database enforces these (`private.can_manage`, `private.is_hr`, `private.is_staff`).
New users get an email with a link to set their password, once `EMAIL_USER` and `EMAIL_PASSWORD` are set
(see `.env.example`). It works once, for 3 days. Without email, HR gives them a temporary password that they must change. Users are turned off, not deleted.
Nobody can turn off their own account, so one Super Admin always stays active.

**Approval PIN:** for when the camera can't recognise an employee. Staff create a 6 digit PIN
under **My profile** and type it on the attendance device with the employee number and a reason.
It works once, for 10 minutes. The record keeps who approved it and why. Five wrong PINs lock
PIN entry on that device for 15 minutes.

## Attendance

HR opens **Stores** on a phone or tablet and taps **Use this device here**. That signs HR
out, and from then on the app opens on the scan screen, until HR disconnects it.
Opening the scan screen also signs out any staff member who forgot to. The browser forgets
the setup after 400 days at most, or when its site data is cleared.

- The time comes from the server and the location from the device's setup.
- The person looks at the camera and blinks. No name shows until the blink is seen,
  so a photo is refused. The face is followed frame by frame, so it can't be swapped for a
  photo in between. A video of someone blinking could still pass, so the
  camera picture is saved with each face record (`attendance_photos`) and shown on the Attendance page.
  Pictures older than 60 days are removed when a new one is saved.
- Matching limits are in `kiosk_identify`. Check them with real staff before payroll use.
- Time in and time out take turns; the server refuses anything else. A time in older than
  16 hours (`private.max_shift`) counts as a missed time out, and the next record is a time in.
- Nobody can be timed in at two stores. Timing in at another store times them out at the first one
  at the same moment, with "Moved to" as the reason.
- For a minute after a record nothing more can be recorded, so someone who stays in front
  of the camera can't time out by accident.
- Hours (`attendance_report`) run from each time in to its time out, in whole minutes, and
  belong to the day the shift started. Records without a partner count as no hours and are flagged.
- Attendance and Reports show all stores or one. A shift belongs to the store where it started.
- Employees log their breaks at the store with **Start break** and **End break**. A break is a time out and a time in
  with `is_break`. Work after a break counts for the day the shift started, also past midnight.
- **Attendance** shows each person's time in, breaks, time out and hours for a day. Opening one lists the work and
  breaks in order with their totals. Reports and the Excel files have the break time too.
- A full day (8 hours) without a break, or 30 minutes timed out, is flagged. A manager says when the break was or that
  there was none, and then HR approves it or sends it back. Until then the payslip can't be finished.
- **DTR approval:** for each pay period a manager checks an employee's daily time record and submits it, and then HR
  approves it or sends it back. The payslip needs an approved DTR of the same dates. When attendance changes after that,
  the DTR has to be submitted again. HR can't submit, managers can't approve, and Super Admins can do both.
- Records are never edited or deleted. HR cancels one, with a reason, and adds another.

## Pay and benefits

HR and super admins set these on the employee's page. Managers can't read them, in the app or the database.

- A wage counts from its start date. A raise is a new wage, so old reports keep the old one.
  Its type is basic or training, because the payslip will list those hours apart.
- Breaks are not paid. Each full hour after 8 hours of work in a day is overtime, at 125% of the wage, or 130% of
  the holiday pay. Minutes past the last full hour of a day are shown, but not paid.
- **Show pay** in Reports adds pay: hours × the wage on the day the shift started. Each shift is
  rounded to the centavo, so the days add up to the total. Hours without a wage are flagged.
- **Holidays** lists dates, types and the percentage of the wage paid for hours worked. A shift counts
  for the day it started. A new percentage counts for holidays from today on; past ones keep theirs.
  Pay for a holiday that was not worked is not computed.
- **Payslips** fills in hours, wages and holidays from attendance, and HR types the rest. A draft follows
  attendance. A finished payslip keeps its numbers until it is reopened. No day can be on two payslips.
  **Finish ready** finishes all without problems, and a finished one can be marked as paid.
- **Cash advances** keeps what each employee owes. Payslips take the agreed amount until it is repaid.
- **Contributions** adds up finished payslips by month, and **13th month pay** is a twelfth of the year's
  basic pay on them.
- Payslips compute SSS, PhilHealth and Pag-IBIG from the pay of the month, less what finished payslips of that
  month took. HR can set a fixed monthly amount on the employee's page or type one on a payslip. The rates are in
  `lib/pay.ts`; check them every January.

## Signing in

Without **Remember me** the login ends when the browser closes. With it, the login stays on that
device. Phones may keep a closed browser running, so on a shared phone people should sign out.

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

- The scan runs on the phone or tablet. Registering saves only 128 numbers per view, no photo.
  Only a time in or time out saves a picture.
- The app cannot read those numbers back, even for HR (`supabase/migrations`).
- They are deleted when consent is withdrawn or the employee is set to inactive.
- Faces registered on one device work on every device. If a camera struggles with someone,
  open them on that phone and use **Add scan from this phone**.
- A face that already belongs to another employee is refused.
- Staff should be present during registration.
- The consent text in `lib/consent.ts` is a draft for the Data Protection Officer to review.
