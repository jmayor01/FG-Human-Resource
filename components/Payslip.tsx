import { peso } from "@/lib/pay";
import type { Slip } from "@/lib/payslip";
import { rangeName } from "@/lib/time";

const money = (amount: number | null) => (amount === null ? "–" : amount < 0 ? `−${peso(-amount)}` : peso(amount));

/** One payslip, on half an A4 sheet when printed. */
export function Payslip({ slip, draft }: { slip: Slip; draft?: boolean }) {
  const part = (title: string, rows: { name: string; amount: number | null }[], sumName: string, sum: number) => (
    <section>
      <h3>{title}</h3>
      <table><tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}</td><td className="num">{money(r.amount)}</td></tr>)}</tbody></table>
      <p className="sum"><span>{sumName}</span><span>{money(sum)}</span></p>
    </section>
  );
  return (
    <article className="slip" aria-label={`Payslip of ${slip.name}`}>
      <h2>FATGRILL PAYSLIP DETAILS</h2>
      {draft && <p className="draft">DRAFT – not final</p>}
      <dl>
        <div><dt>Payroll period</dt><dd>{rangeName(slip)}, {slip.to.slice(0, 4)}</dd></div>
        <div><dt>Employee #</dt><dd>{slip.no}</dd></div>
        <div><dt>Employee name</dt><dd>{slip.name}</dd></div>
        <div><dt>Store name</dt><dd>{slip.stores || "–"}</dd></div>
        <div><dt>Training (hrs)</dt><dd>{slip.training || "–"}</dd></div>
        <div><dt>Basic (hrs)</dt><dd>{slip.basic || "–"}</dd></div>
      </dl>
      <div className="parts">
        <section>
          <h3>Time keeping</h3>
          <table>
            <thead><tr><th></th><th className="num">Training</th><th className="num">Basic</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {slip.time.map((r, i) => (
                <tr key={r.name}><td>{r.name}</td><td className="num">{r.training || "–"}</td><td className="num">{r.basic || "–"}</td><td className="num">{i === 0 ? "" : money(r.amount)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="sum"><span>Total gross pay</span><span>{money(slip.gross)}</span></p>
        </section>
        {slip.byStore && slip.byStore.length > 0 && (
          <section className="places">
            <h3>Hours per store</h3>
            <table>
              <thead><tr><th></th><th className="num">Regular</th><th className="num">Holiday</th><th className="num">OT</th><th className="num">Total</th></tr></thead>
              <tbody>{slip.byStore.map((s) => <tr key={s.name}><td>{s.name}</td>{[s.regular, s.holiday, s.overtime, s.total].map((h, i) => <td className="num" key={i}>{h || "–"}</td>)}</tr>)}</tbody>
            </table>
          </section>
        )}
        {part("Compensation", slip.extras, "Total compensation", slip.compensation)}
        {part("Deductions", slip.deductions, "Total deduction", slip.deducted)}
      </div>
      <p className="net"><span>TOTAL NET PAY</span><span>{money(slip.net)}</span></p>
      <div className="sign"><p><strong>Payment received by:</strong><span>Name and signature</span></p><p><span>Date</span></p></div>
    </article>
  );
}
