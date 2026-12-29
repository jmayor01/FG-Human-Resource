import Form from "next/form";
import Link from "next/link";
import { Avatar } from "@/components/Icon";
import { StorePicker } from "@/components/StorePicker";
import { peso } from "@/lib/pay";
import { getReport, latestPeriods, periodOf, PERIODS, readRange, STATUS, type Period, type Range, type Shift } from "@/lib/report";
import { isHr } from "@/lib/roles";
import { getStores } from "@/lib/stores";
import { requireStaff } from "@/lib/supabase";
import { hours, longDay, manilaClock, manilaDate, manilaTime, shortDay } from "@/lib/time";
import { PrintButton } from "./PrintButton";

/** A date without its weekday, such as Dec 1. */
const monthDay = (day: string) => shortDay(day).split(", ")[1];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; pay?: string; store?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const asked = await searchParams;
  const { from, to } = readRange(asked);
  // Off until asked for, so a report shown or printed for employees has no wages on it.
  const pay = isHr(staff.role) && asked.pay === "1";
  const { stores, store } = await getStores(supabase, asked.store);
  const link = (range: Range, withPay = pay) => `from=${range.from}&to=${range.to}${withPay ? "&pay=1" : ""}${store ? `&store=${store.id}` : ""}`;
  const totals = await getReport(supabase, from, to, pay, store?.name);
  const isShown = (range: Range) => range.from === from && range.to === to;
  const kinds = Object.keys(PERIODS) as Period[];
  // Not one of these when other dates were chosen.
  const kind = kinds.find((k) => isShown(periodOf(k, from)));
  const periods = latestPeriods(kind ?? "half");
  const isOther = !periods.some(isShown);
  const chip = (range: Range) => (
    <Link key={range.from} href={`/reports?${link(range)}`} aria-current={isShown(range) ? "true" : undefined}>
      {monthDay(range.from)} – {range.from.slice(0, 7) === range.to.slice(0, 7) ? Number(range.to.slice(8)) : monthDay(range.to)}
    </Link>
  );
  const problems = totals.reduce((sum, t) => sum + t.problems, 0);
  const sum = (key: "minutes" | "pay" | "holidayPay" | "noWage") => totals.reduce((total, t) => total + t[key], 0);
  // A shift past midnight ends on another date.
  const out = (s: Shift) => s.timeOut && (
    <>{manilaClock(s.timeOut)}{manilaDate(new Date(s.timeOut)) !== s.day && <><br /><span className="muted">next day</span></>}</>
  );

  return (
    <>
      <h1>{pay ? "Attendance and pay report" : "Attendance report"}</h1>
      <p>{store && <><strong>{store.name}</strong><br /></>}<strong>{longDay(from)}</strong> to <strong>{longDay(to)}</strong><span className="muted printonly"> · made {manilaTime(new Date().toISOString())}</span></p>
      <div className="stack noprint">
        <StorePicker stores={stores} store={store} />
        <nav className="segments" aria-label="Pay period">
          {kinds.map((k) => (
            <Link key={k} href={`/reports?${link(periodOf(k, manilaDate()))}`} aria-current={k === kind ? "true" : undefined}>{PERIODS[k]}</Link>
          ))}
        </nav>
        <div className="chips" role="group" aria-label="Dates">{periods.map(chip)}</div>
        <details className="more" open={isOther || undefined}>
          <summary>Choose other dates</summary>
          <Form action="/reports" className="row dates" key={from + to}>
            {pay && <input type="hidden" name="pay" value="1" />}
            {store && <input type="hidden" name="store" value={store.id} />}
            <label className="field">From<input type="date" name="from" defaultValue={from} required /></label>
            <label className="field">To<input type="date" name="to" defaultValue={to} required /></label>
            <button className="btn plain">Show</button>
          </Form>
        </details>
        {isHr(staff.role) && (
          <Link className="btn plain" style={{ justifySelf: "start" }} href={`/reports?${link({ from, to }, !pay)}`}>{pay ? "Hide pay" : "Show pay"}</Link>
        )}
      </div>

      {totals.length === 0 ? <p className="card muted">No attendance{store && ` at ${store.name}`} in these dates.</p> : (
        <>
          {problems > 0 && (
            <p className="warning">
              <strong>{problems === 1 ? "1 record needs fixing." : `${problems} records need fixing.`}</strong>
              {" "}A time in or time out is missing, so those hours are not counted.
              {isHr(staff.role) ? " Open the employee below and tap the date to add it." : " Ask HR to add it."}
            </p>
          )}
          {pay && (
            <section className="card">
              <div>
                <span className="muted">{store ? `Pay for work at ${store.name}` : "Pay for everyone"}</span><br />
                <strong className="money">{peso(sum("pay"))}</strong> <span className="muted">for {hours(sum("minutes") - sum("noWage"))}</span>
              </div>
              {sum("holidayPay") > 0 && <p>Includes <strong>{peso(sum("holidayPay"))}</strong> extra for holidays.</p>}
              <p className="muted">Hours × hourly wage, with the percentage of <Link href="/holidays">holidays</Link>. Overtime, unpaid breaks and contributions are not computed yet.</p>
            </section>
          )}
          {sum("noWage") > 0 && (
            <p className="warning"><strong>Some hours have no wage.</strong> They are not in the pay below. Set the wage, or an earlier start date, on the employee&apos;s page.</p>
          )}
          <table className="printonly">
            <thead><tr><th>Employee</th><th className="num">Days</th><th className="num">Hours</th>{pay && <th className="num">Pay</th>}<th className="num">To fix</th></tr></thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.id}><td>{t.name} <span className="muted">{t.no}</span></td><td className="num">{t.days}</td><td className="num"><strong>{hours(t.minutes)}</strong></td>{pay && <td className="num">{peso(t.pay)}</td>}<td className="num">{t.problems || ""}</td></tr>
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
                      {t.noWage > 0 && <> <span className="tag warn">{t.noWage === t.minutes ? "No wage set" : `${hours(t.noWage)} without a wage`}</span></>}
                    </span>
                    <span className="total"><strong>{hours(t.minutes)}</strong>{pay && <><br />{peso(t.pay)}</>}</span>
                  </summary>
                  <table>
                    <thead><tr><th>Date</th><th>In</th><th>Out</th><th className="num">Hours</th></tr></thead>
                    <tbody>
                      {t.shifts.map((s) => (
                        <tr key={s.timeIn ?? s.timeOut}>
                          <td><Link href={`/attendance?day=${s.day}&who=${t.id}${store ? `&store=${store.id}` : ""}`}>{shortDay(s.day)}</Link><br /><span className="muted">{s.store}</span>{s.holiday && <><br /><span className="muted"><strong>{s.holiday.name}</strong> {s.holiday.percent}%</span></>}</td>
                          <td>{s.timeIn ? manilaClock(s.timeIn) : "—"}</td>
                          <td>{out(s) ?? "—"}</td>
                          <td className="num">
                            {s.minutes !== null ? hours(s.minutes) : <span className={s.status === "working" ? undefined : "bad"}>{STATUS[s.status]}</span>}
                            {s.pay !== undefined && <><br /><span className="muted">{peso(s.pay)}</span></>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><td colSpan={3}>Total{t.holidayPay > 0 && <><br /><span className="muted">{peso(t.holidayPay)} is holiday extra</span></>}</td><td className="num">{hours(t.minutes)}{pay && <><br />{peso(t.pay)}</>}</td></tr></tfoot>
                  </table>
                  {pay && <p className="noprint"><Link href={`/employees/${t.id}`}>Wage and benefits</Link></p>}
                </details>
              </li>
            ))}
          </ul>
          <section className="card noprint">
            <h2>Save or send this report</h2>
            <div className="row">
              <PrintButton />
              <a className="btn plain" href={`/reports/download?${link({ from, to })}`}>Excel: totals</a>
              <a className="btn plain" href={`/reports/download?${link({ from, to })}&daily=1`}>Excel: every day</a>
            </div>
          </section>
          <p className="muted">Hours run from each time in to its time out. Breaks count as work unless the employee times out for them.
            {store && " A shift belongs to the store where it started. Hours at other stores are not in this report."}</p>
        </>
      )}
    </>
  );
}
