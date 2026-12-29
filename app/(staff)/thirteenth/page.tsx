import Link from "next/link";
import { Avatar } from "@/components/Icon";
import { peso } from "@/lib/pay";
import { requireHr } from "@/lib/supabase";
import { getThirteenth, readYear } from "@/lib/thirteenth";
import { manilaDate } from "@/lib/time";

export default async function ThirteenthPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { supabase } = await requireHr();
  const now = Number(manilaDate().slice(0, 4));
  const year = readYear((await searchParams).year, manilaDate());
  const rows = await getThirteenth(supabase, year);
  const sum = (key: "basic" | "amount") => rows.reduce((total, r) => total + r[key], 0);
  return (
    <>
      <h1>13th month pay</h1>
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Year">
          {[...new Set([now - 1, now, year])].sort().map((y) => <Link key={y} href={`/thirteenth?year=${y}`} aria-current={y === year ? "true" : undefined}>{y}</Link>)}
        </div>
        {rows.length > 0 && <a className="btn plain end" href={`/thirteenth/download?year=${year}`}>Excel</a>}
      </div>
      <p className="warning"><strong>Only finished payslips in this app are counted.</strong> Pay from before you used the app is not included, so add it yourself.</p>
      {rows.length === 0 ? <p className="card muted">No payslip that ends in {year} is finished yet.</p> : (
        <table className="data">
          <thead><tr><th>Employee</th><th className="num">Payslips</th><th className="num">Basic pay in {year}</th><th className="num">13th month pay</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.person.id}>
                <td className="who"><Avatar first={r.person.first_name} last={r.person.last_name} /><span className="grow"><strong>{r.person.last_name}, {r.person.first_name}</strong><br /><span className="muted">{r.person.employee_no}</span></span></td>
                <td className="num wide">{r.payslips}</td><td className="num wide">{peso(r.basic)}</td><td className="num"><strong>{peso(r.amount)}</strong></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="wide"></td><td className="num wide">{peso(sum("basic"))}</td><td className="num">{peso(sum("amount"))}</td></tr></tfoot>
        </table>
      )}
      <p className="muted">Basic pay ÷ 12. Basic pay is hours worked at the normal wage plus paid leave, less lates, undertime and absences. Holiday extra, overtime, tips and allowances are not in it. Ask your accountant if this fits your company.</p>
    </>
  );
}
