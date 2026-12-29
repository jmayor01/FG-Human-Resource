import Form from "next/form";
import { BENEFITS, peso } from "@/lib/pay";
import { getMonth, readMonth } from "@/lib/contributions";
import { requireHr } from "@/lib/supabase";
import { manilaDate } from "@/lib/time";

export default async function ContributionsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { supabase } = await requireHr();
  const month = readMonth((await searchParams).month, manilaDate());
  const rows = await getMonth(supabase, month);
  const sum = (i: number, key: "employee" | "company") => rows.reduce((total, r) => total + r.parts[i][key], 0);
  const short = rows.some((r) => r.parts.some((p) => p.employee !== p.expected));
  return (
    <>
      <h1>Contributions</h1>
      <div className="toolbar">
        <Form action="/contributions" className="row dates" key={month}>
          <label className="field">Month<input type="month" name="month" defaultValue={month} required /></label>
          <button className="btn plain">Show</button>
        </Form>
        {rows.length > 0 && <a className="btn plain end" href={`/contributions/download?month=${month}`}>Excel</a>}
      </div>
      {rows.length === 0 ? <p className="card muted">No payslip that ends in this month is finished yet.</p> : (
        <>
          <div className="cards">
            {BENEFITS.map((b, i) => (
              <section className="card" key={b.kind}>
                <h2>{b.name}</h2>
                <dl><dt>Employees</dt><dd>{peso(sum(i, "employee"))}</dd><dt>Company</dt><dd>{peso(sum(i, "company"))}</dd><dt>To pay</dt><dd><strong>{peso(sum(i, "employee") + sum(i, "company"))}</strong></dd></dl>
              </section>
            ))}
          </div>
          {short && <p className="warning">Amounts marked * are different from the amount for this month. For example, an amount was changed on a payslip.</p>}
          <div className="scroll" tabIndex={0} role="region" aria-label="Contributions by employee">
            <table className="plain">
              <thead>
                <tr><th rowSpan={2}>Employee</th>{BENEFITS.map((b) => <th key={b.kind} colSpan={3} scope="colgroup">{b.name}</th>)}</tr>
                <tr>{BENEFITS.flatMap((b) => [<th key={b.kind}>Number</th>, <th key={`${b.kind}e`} className="num">Employee</th>, <th key={`${b.kind}c`} className="num">Company</th>])}</tr>
              </thead>
              <tbody>
                {rows.map(({ person, parts }) => (
                  <tr key={person.id}>
                    <td><strong>{person.last_name}, {person.first_name}</strong><br /><span className="muted">{person.employee_no}</span></td>
                    {parts.flatMap((p) => [
                      <td key={p.kind}>{p.number || <span className="bad">Not set</span>}</td>,
                      <td key={`${p.kind}e`} className="num">{peso(p.employee)}{p.employee !== p.expected && " *"}</td>,
                      <td key={`${p.kind}c`} className="num">{peso(p.company)}</td>,
                    ])}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total</td>{BENEFITS.flatMap((b, i) => [<td key={b.kind}></td>, <td key={`${b.kind}e`} className="num">{peso(sum(i, "employee"))}</td>, <td key={`${b.kind}c`} className="num">{peso(sum(i, "company"))}</td>])}</tr></tfoot>
            </table>
          </div>
          <p className="muted">The employee part is what finished payslips that end in this month took. The company part is computed from the pay on those payslips, or it is the monthly amount set on the employee&apos;s page.</p>
        </>
      )}
    </>
  );
}
