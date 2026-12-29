import Link from "next/link";
import { Avatar } from "@/components/Icon";
import { PeriodPicker } from "@/components/PeriodPicker";
import { peso } from "@/lib/pay";
import { getSlips, onPayroll, payState, type Found } from "@/lib/payslip";
import { readRange } from "@/lib/report";
import { requireHr } from "@/lib/supabase";
import { hours, longDay, manilaDate, rangeName, shortDay } from "@/lib/time";
import { FinishAllButton, PaidButton } from "./SlipForms";

function State({ found }: { found: Found }) {
  const state = payState(found);
  if (state === "paid") return <span className="tag good">Paid {shortDay(found.row!.paid_on!).split(", ")[1]}</span>;
  if (state === "finished") return <span className="tag good">Finished</span>;
  if (state === "fix") return <span className="tag warn">To fix</span>;
  if (state === "dtr") return <span className="tag warn">{found.dtr === "submitted" ? "DTR to approve" : "No DTR yet"}</span>;
  if (state === "other") return <span className="tag">On {rangeName({ from: found.others[0].from_day, to: found.others[0].to_day })}</span>;
  return <span className="tag">{{ draft: "Draft", ready: "Not started", none: "No hours" }[state]}</span>;
}

export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { supabase } = await requireHr();
  const range = readRange(await searchParams);
  const dates = `from=${range.from}&to=${range.to}`;
  const all = onPayroll(await getSlips(supabase, range));
  const finished = all.filter((e) => e.row?.final);
  const unpaid = finished.filter((e) => !e.row!.paid_on);
  const ready = all.filter((e) => ["ready", "draft"].includes(payState(e)));
  // Nothing to pay on these, so no amounts are shown.
  const empty = (e: Found) => ["other", "none"].includes(payState(e));
  const sum = (key: "gross" | "compensation" | "deducted" | "net", list = all.filter((e) => !empty(e))) => list.reduce((total, e) => total + e.slip[key], 0);
  const today = manilaDate();

  return (
    <>
      <div>
        <h1>Payroll</h1>
        <p><strong>{longDay(range.from)}</strong> to <strong>{longDay(range.to)}</strong></p>
      </div>
      <div className="toolbar"><PeriodPicker path="/payslips" range={range} /></div>
      <div className="stats">
        <div><strong>{finished.length} of {all.length}</strong>Finished</div>
        <div><strong>{all.filter((e) => payState(e) === "fix").length}</strong>To fix</div>
        <div><strong>{all.filter((e) => payState(e) === "dtr").length}</strong>Waiting for a DTR</div>
        <div><strong>{peso(sum("net", finished))}</strong>Net pay, finished</div>
        <div><strong>{peso(sum("net", unpaid))}</strong>Not paid yet</div>
      </div>
      <div className="row">
        {ready.length > 0 && <FinishAllButton range={range} count={ready.length} early={range.to >= today} />}
        {unpaid.length > 0 && <PaidButton ids={unpaid.map((e) => e.row!.id)} today={today} label={`Mark ${unpaid.length} as paid`} />}
        {finished.length > 0 && <Link className="btn plain" href={`/payslips/print?${dates}`}>Print finished payslips</Link>}
        <Link className="btn plain" href={`/dtr?${dates}`}>DTR approval</Link>
        <a className="btn plain" href={`/payslips/download?${dates}`}>Excel</a>
      </div>
      <table className="data">
        <thead><tr><th>Employee</th><th className="num">Hours</th><th className="num">Gross pay</th><th className="num">Compensation</th><th className="num">Deductions</th><th className="num">Net pay</th><th>Status</th></tr></thead>
        <tbody>
          {all.map((e) => {
            const amount = (value: number) => <td className="num wide">{empty(e) ? "–" : peso(value)}</td>;
            return (
              <tr key={e.person.id} className={e.row?.final ? undefined : "open"}>
                <td className="who">
                  <Avatar first={e.person.first_name} last={e.person.last_name} />
                  <span className="grow">
                    <Link href={`/payslips/${e.person.id}?${dates}`}><strong>{e.person.last_name}, {e.person.first_name}</strong></Link><br />
                    <span className="muted">{e.person.employee_no}</span><span className="muted phone"> · {hours(e.minutes)}{!empty(e) && ` · ${peso(e.slip.net)}`}</span>
                  </span>
                </td>
                <td className="num wide">{hours(e.minutes)}</td>
                {amount(e.slip.gross)}{amount(e.slip.compensation)}{amount(e.slip.deducted)}
                <td className="num wide"><strong>{empty(e) ? "–" : peso(e.slip.net)}</strong></td>
                <td><State found={e} /></td>
              </tr>
            );
          })}
        </tbody>
        <tfoot><tr><td>Total</td><td className="num wide">{hours(all.reduce((total, e) => total + e.minutes, 0))}</td><td className="num wide">{peso(sum("gross"))}</td><td className="num wide">{peso(sum("compensation"))}</td><td className="num wide">{peso(sum("deducted"))}</td><td className="num">{peso(sum("net"))}</td><td className="wide"></td></tr></tfoot>
      </table>
      <p className="muted">Amounts of payslips that are not finished can still change with attendance.</p>
    </>
  );
}
