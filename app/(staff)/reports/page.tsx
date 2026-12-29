import Link from "next/link";
import { getReport, halfMonth, readRange, STATUS } from "@/lib/report";
import { isHr } from "@/lib/roles";
import { requireStaff } from "@/lib/supabase";
import { addDays, hours, longDay, manilaClock, manilaDate, manilaTime } from "@/lib/time";
import { PrintButton } from "./PrintButton";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const { from, to } = readRange(await searchParams);
  const totals = await getReport(supabase, from, to);
  const thisHalf = halfMonth(manilaDate());
  const lastHalf = halfMonth(addDays(thisHalf.from, -1));
  const link = (range: { from: string; to: string }) => `/reports?from=${range.from}&to=${range.to}`;
  const problems = totals.reduce((sum, t) => sum + t.problems, 0);
  // A shift past midnight ends on another date.
  const outClock = (shift: { day: string; timeOut: string }) =>
    manilaClock(shift.timeOut) + (manilaDate(new Date(shift.timeOut)) === shift.day ? "" : " (next day)");

  return (
    <>
      <h1>Attendance report</h1>
      <p><strong>{longDay(from)}</strong> to <strong>{longDay(to)}</strong> <span className="muted">· made {manilaTime(new Date().toISOString())}</span></p>
      <div className="stack noprint">
        <div className="row">
          <Link className="btn plain" href={link(thisHalf)}>This half of the month</Link>
          <Link className="btn plain" href={link(lastHalf)}>Last half</Link>
        </div>
        <form className="row" style={{ alignItems: "end" }} key={from + to}>
          <label className="field">From<input type="date" name="from" defaultValue={from} required /></label>
          <label className="field">To<input type="date" name="to" defaultValue={to} required /></label>
          <button className="btn plain">Show</button>
        </form>
        {totals.length > 0 && (
          <div className="row">
            <PrintButton />
            <a className="btn plain" href={`/reports/download?from=${from}&to=${to}`}>Download totals (Excel)</a>
            <a className="btn plain" href={`/reports/download?from=${from}&to=${to}&daily=1`}>Download daily records (Excel)</a>
          </div>
        )}
      </div>

      {totals.length === 0 ? <p className="card">No attendance in these dates.</p> : (
        <>
          {problems > 0 && (
            <p className="error">
              {problems === 1 ? "1 record has" : `${problems} records have`} no matching time in or time out, so those hours are not counted.
              {isHr(staff.role) ? " Add what is missing under Attendance." : " Ask HR to add what is missing."}
            </p>
          )}
          <section className="card scroll">
            <h2>Total hours</h2>
            <table>
              <thead><tr><th>Employee</th><th className="num">Days</th><th className="num">Hours</th><th className="num">To fix</th></tr></thead>
              <tbody>
                {totals.map((t) => (
                  <tr key={t.id}>
                    <td><a href={`#e${t.id}`}>{t.name}</a> <span className="muted">{t.no}</span></td>
                    <td className="num">{t.days}</td><td className="num"><strong>{hours(t.minutes)}</strong></td>
                    <td className="num">{t.problems || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {totals.map((t) => (
            <section className="card scroll" key={t.id} id={`e${t.id}`}>
              <h2>{t.name} <span className="muted">{t.no}</span></h2>
              <table>
                <thead><tr><th>Date</th><th>Time in</th><th>Time out</th><th>Store</th><th className="num">Hours</th></tr></thead>
                <tbody>
                  {t.shifts.map((s) => (
                    <tr key={s.timeIn ?? s.timeOut}>
                      <td>{longDay(s.day)}</td>
                      <td>{s.timeIn ? manilaClock(s.timeIn) : "—"}</td>
                      <td>{s.timeOut ? outClock({ day: s.day, timeOut: s.timeOut }) : "—"}</td>
                      <td>{s.store}</td>
                      <td className="num">
                        {s.minutes !== null ? hours(s.minutes)
                          : s.status === "working" ? STATUS.working
                          : <Link className="bad" href={`/attendance?day=${s.day}`}>{STATUS[s.status]}</Link>}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={4}>Total</td><td className="num">{hours(t.minutes)}</td></tr></tfoot>
              </table>
            </section>
          ))}
          <p className="muted">Hours run from each time in to its time out. Breaks count as work unless the employee times out for them.</p>
        </>
      )}
    </>
  );
}
