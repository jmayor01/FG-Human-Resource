import Form from "next/form";
import Link from "next/link";
import { Avatar } from "@/components/Icon";
import { getReport, halfMonth, readRange, STATUS, type Shift } from "@/lib/report";
import { isHr } from "@/lib/roles";
import { requireStaff } from "@/lib/supabase";
import { addDays, hours, longDay, manilaClock, manilaDate, manilaTime, shortDay } from "@/lib/time";
import { PrintButton } from "./PrintButton";

type Range = { from: string; to: string };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const { from, to } = readRange(await searchParams);
  const totals = await getReport(supabase, from, to);
  const thisHalf = halfMonth(manilaDate());
  const lastHalf = halfMonth(addDays(thisHalf.from, -1));
  const isShown = (range: Range) => range.from === from && range.to === to;
  const isOther = !isShown(thisHalf) && !isShown(lastHalf);
  const chip = (range: Range) => (
    <Link href={`/reports?from=${range.from}&to=${range.to}`} aria-current={isShown(range) ? "true" : undefined}>
      {shortDay(range.from).split(", ")[1]} – {Number(range.to.slice(8))}
    </Link>
  );
  const problems = totals.reduce((sum, t) => sum + t.problems, 0);
  // A shift past midnight ends on another date.
  const out = (s: Shift) => s.timeOut && (
    <>{manilaClock(s.timeOut)}{manilaDate(new Date(s.timeOut)) !== s.day && <><br /><span className="muted">next day</span></>}</>
  );

  return (
    <>
      <h1>Attendance report</h1>
      <p><strong>{longDay(from)}</strong> to <strong>{longDay(to)}</strong><span className="muted printonly"> · made {manilaTime(new Date().toISOString())}</span></p>
      <div className="stack noprint">
        <div className="chips" role="group" aria-label="Dates">{chip(lastHalf)}{chip(thisHalf)}</div>
        <details className="more" open={isOther || undefined}>
          <summary>Choose other dates</summary>
          <Form action="/reports" className="row dates" key={from + to}>
            <label className="field">From<input type="date" name="from" defaultValue={from} required /></label>
            <label className="field">To<input type="date" name="to" defaultValue={to} required /></label>
            <button className="btn plain">Show</button>
          </Form>
        </details>
      </div>

      {totals.length === 0 ? <p className="card muted">No attendance in these dates.</p> : (
        <>
          {problems > 0 && (
            <p className="warning">
              <strong>{problems === 1 ? "1 record needs fixing." : `${problems} records need fixing.`}</strong>
              {" "}A time in or time out is missing, so those hours are not counted.
              {isHr(staff.role) ? " Open the employee below and tap the date to add it." : " Ask HR to add it."}
            </p>
          )}
          <table className="printonly">
            <thead><tr><th>Employee</th><th className="num">Days</th><th className="num">Hours</th><th className="num">To fix</th></tr></thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.id}><td>{t.name} <span className="muted">{t.no}</span></td><td className="num">{t.days}</td><td className="num"><strong>{hours(t.minutes)}</strong></td><td className="num">{t.problems || ""}</td></tr>
              ))}
            </tbody>
          </table>
          <ul className="list report">
            {totals.map((t) => (
              <li key={t.id}>
                <details className="person">
                  <summary>
                    <Avatar first={t.name.split(", ")[1] ?? ""} last={t.name} />
                    <span className="grow">
                      <strong>{t.name}</strong><br />
                      <span className="muted">{t.no} · {t.days === 1 ? "1 day" : `${t.days} days`}</span>
                      {t.problems > 0 && <> <span className="tag warn">{t.problems} to fix</span></>}
                    </span>
                    <strong className="total">{hours(t.minutes)}</strong>
                  </summary>
                  <table>
                    <thead><tr><th>Date</th><th>In</th><th>Out</th><th className="num">Hours</th></tr></thead>
                    <tbody>
                      {t.shifts.map((s) => (
                        <tr key={s.timeIn ?? s.timeOut}>
                          <td><Link href={`/attendance?day=${s.day}&who=${t.id}`}>{shortDay(s.day)}</Link><br /><span className="muted">{s.store}</span></td>
                          <td>{s.timeIn ? manilaClock(s.timeIn) : "—"}</td>
                          <td>{out(s) ?? "—"}</td>
                          <td className="num">
                            {s.minutes !== null ? hours(s.minutes) : <span className={s.status === "working" ? undefined : "bad"}>{STATUS[s.status]}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><td colSpan={3}>Total</td><td className="num">{hours(t.minutes)}</td></tr></tfoot>
                  </table>
                </details>
              </li>
            ))}
          </ul>
          <section className="card noprint">
            <h2>Save or send this report</h2>
            <div className="row">
              <PrintButton />
              <a className="btn plain" href={`/reports/download?from=${from}&to=${to}`}>Excel: totals</a>
              <a className="btn plain" href={`/reports/download?from=${from}&to=${to}&daily=1`}>Excel: every day</a>
            </div>
          </section>
          <p className="muted">Hours run from each time in to its time out. Breaks count as work unless the employee times out for them.</p>
        </>
      )}
    </>
  );
}
