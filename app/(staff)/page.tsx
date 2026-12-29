import Link from "next/link";
import { getHolidays, getRates, peso, rateOn } from "@/lib/pay";
import { getSlips, onPayroll, payState } from "@/lib/payslip";
import { atWork, getShifts, isProblem, periodOf, STATUS } from "@/lib/report";
import { isHr } from "@/lib/roles";
import { getStores } from "@/lib/stores";
import { requireStaff } from "@/lib/supabase";
import { addDays, longDay, manilaClock, manilaDate, rangeName, shortDay } from "@/lib/time";

/** How far back missing records are looked for. */
const LOOK_BACK = 14;

export default async function OverviewPage() {
  const { supabase, staff } = await requireStaff();
  const today = manilaDate();
  const hr = isHr(staff.role);
  const range = periodOf("half", today);
  const [{ stores }, employees, shifts, payroll, rates, holidays, waiting] = await Promise.all([
    getStores(supabase),
    supabase.from("employees").select("id, first_name, last_name, face_templates(id)").eq("status", "active").order("last_name"),
    getShifts(supabase, addDays(today, -LOOK_BACK), today),
    hr ? getSlips(supabase, range).then(onPayroll) : [],
    hr ? getRates(supabase) : [],
    hr ? getHolidays(supabase, today, addDays(today, 60)) : [],
    // Submitted and not approved, or sent back.
    supabase.from("dtrs").select("from_day, to_day, submitted_at").is("approved_at", null),
  ]);
  if (employees.error ?? waiting.error) throw employees.error ?? waiting.error;
  const working = shifts.filter(atWork);
  const came = new Set(shifts.filter((s) => s.day === today).map((s) => s.employeeId)).size;
  const broken = shifts.filter(isProblem).reverse();
  // Each one only for those who can do the next step.
  const breaks = shifts.filter((s) => (s.check?.state === "check" ? staff.role !== "hr" : s.check && hr)).reverse();
  const dtrs = [...Map.groupBy(waiting.data!.filter((d) => (d.submitted_at ? hr : staff.role !== "hr")), (d) => `${d.from_day} ${d.to_day} ${d.submitted_at ? "yes" : ""}`).values()]
    .map((list) => ({ from: list[0].from_day as string, to: list[0].to_day as string, count: list.length, submitted: !!list[0].submitted_at }));
  const noFace = employees.data.filter((e) => e.face_templates.length === 0);
  const noWage = hr ? employees.data.filter((e) => !rateOn(rates.filter((r) => r.employee_id === e.id), today)) : [];
  const finished = payroll.filter((e) => e.row?.final);
  const names = (list: { id: string; first_name: string; last_name: string }[]) => (
    <span className="muted">{list.slice(0, 4).map((e) => `${e.first_name} ${e.last_name}`).join(", ")}{list.length > 4 && ` and ${list.length - 4} more`}</span>
  );
  const dates = `from=${range.from}&to=${range.to}`;

  return (
    <>
      <div>
        <h1>Overview</h1>
        <p className="muted">{longDay(today)}</p>
      </div>
      <div className="stats">
        <Link href="/attendance"><strong>{working.length}</strong>At work now</Link>
        <Link href="/attendance"><strong>{came}</strong>Came today</Link>
        <Link href="/employees"><strong>{employees.data.length}</strong>Employees</Link>
        {hr && <Link href={`/payslips?${dates}`}><strong>{finished.length}/{payroll.length}</strong>Payslips, {rangeName(range)}</Link>}
      </div>
      <div className="cards">
        <section className="card">
          <h2>To do</h2>
          {dtrs.length + broken.length + breaks.length + noFace.length + noWage.length === 0 ? <p className="muted">Nothing needs fixing.</p> : (
            <ul className="records">
              {dtrs.map((d) => (
                <li key={`${d.from}${d.to}${d.submitted}`}>
                  <span><strong>{d.count === 1 ? "1 DTR" : `${d.count} DTRs`} {d.submitted ? "to approve" : "sent back by HR"}</strong><br /><span className="muted">{rangeName(d)}</span></span>
                  <Link className="linklike" href={`/dtr?from=${d.from}&to=${d.to}`}>{d.submitted ? "Approve" : "Check"}</Link>
                </li>
              ))}
              {broken.slice(0, 6).map((s) => (
                <li key={s.employeeId + (s.timeIn ?? s.timeOut)}>
                  <span><strong>{s.name}</strong><br /><span className="muted">{STATUS[s.status]} on {shortDay(s.day)}, {s.store}</span></span>
                  <Link className="linklike" href={`/attendance?day=${s.day}&who=${s.employeeId}`}>{hr ? "Fix" : "Open"}</Link>
                </li>
              ))}
              {broken.length > 6 && <li><span>{broken.length - 6} more missing records in the last {LOOK_BACK} days</span><Link className="linklike" href="/reports">Reports</Link></li>}
              {breaks.slice(0, 6).map((s) => (
                <li key={`${s.employeeId}${s.day}`}>
                  <span><strong>{s.name}</strong><br /><span className="muted">{s.check!.state === "check" ? "No break logged" : "Break to approve"} on {shortDay(s.day)}</span></span>
                  <Link className="linklike" href={`/attendance?day=${s.day}&who=${s.employeeId}`}>{s.check!.state === "check" ? "Check" : "Approve"}</Link>
                </li>
              ))}
              {breaks.length > 6 && <li><span>{breaks.length - 6} more days without a break logged</span><Link className="linklike" href="/reports">Reports</Link></li>}
              {noFace.length > 0 && <li><span><strong>{noFace.length} without a face scan</strong><br />{names(noFace)}</span><Link className="linklike" href="/employees">Open</Link></li>}
              {noWage.length > 0 && <li><span><strong>{noWage.length} without a wage</strong><br />{names(noWage)}</span><Link className="linklike" href={`/employees/${noWage[0].id}`}>Set</Link></li>}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>At work now</h2>
          {working.length === 0 ? <p className="muted">Nobody is timed in.</p> : stores.filter((s) => working.some((w) => w.store === s.name)).map((store) => (
            <div key={store.id}>
              <strong>{store.name}</strong>
              <ul className="records">
                {working.filter((w) => w.store === store.name).map((w) => <li key={w.employeeId}><span>{w.name}</span><span className="muted">{w.status === "on_break" ? `on break since ${manilaClock(w.timeOut!)}` : `since ${manilaClock(w.timeIn!)}`}</span></li>)}
              </ul>
            </div>
          ))}
        </section>
        {staff.role !== "hr" && (
          <section className="card">
            <h2>DTR, {rangeName(range)}</h2>
            <p className="muted">Check the days, times and breaks of each employee, then submit them to HR.</p>
            <Link className="btn plain" href={`/dtr?${dates}`}>Check time records</Link>
          </section>
        )}
        {hr && (
          <section className="card">
            <h2>Payroll, {rangeName(range)}</h2>
            <dl>
              <dt>Finished</dt><dd>{finished.length} of {payroll.length}</dd>
              <dt>To fix</dt><dd>{payroll.filter((e) => payState(e) === "fix").length}</dd>
              <dt>Net pay so far</dt><dd>{peso(payroll.reduce((sum, e) => sum + (e.minutes > 0 || e.row ? e.slip.net : 0), 0))}</dd>
            </dl>
            <Link className="btn plain" href={`/payslips?${dates}`}>Open payroll</Link>
          </section>
        )}
        {hr && (
          <section className="card">
            <h2>Coming holidays</h2>
            {holidays.length === 0 ? <p className="muted">None in the next 60 days. <Link href="/holidays">Add holidays</Link></p> : (
              <ul className="records">{holidays.map((h) => <li key={h.day}><span><strong>{h.name}</strong><br /><span className="muted">{h.type.name} · {h.percent}%</span></span><span>{shortDay(h.day)}</span></li>)}</ul>
            )}
          </section>
        )}
      </div>
    </>
  );
}
