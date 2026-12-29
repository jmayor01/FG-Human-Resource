import type { SupabaseClient } from "@supabase/supabase-js";
import { centavos, getRates, peso, rateOn, type Benefit, type Rate } from "@/lib/pay";
import { longDay, manilaDate } from "@/lib/time";
import { BenefitsForm, RemoveWageButton, WageButton } from "./PayForms";

type Props = { supabase: SupabaseClient; employeeId: string; dateHired: string | null };

/** Wage and contributions of one employee. For HR and super admins only. */
export async function PayCard({ supabase, employeeId, dateHired }: Props) {
  const [rates, { data, error }] = await Promise.all([
    getRates(supabase, employeeId),
    supabase.from("benefits").select("kind, number, employee_share, company_share").eq("employee_id", employeeId).returns<Benefit[]>(),
  ]);
  if (error) throw error;
  const today = manilaDate();
  const now = rateOn(rates, today);
  const next = rates.findLast((r) => r.starts_on > today);
  const wage = (r: Rate) => `${peso(centavos(r.hourly_rate))} an hour${r.kind === "training" ? " (training)" : ""} from ${longDay(r.starts_on)}`;
  const sum = (key: "employee_share" | "company_share") => data.reduce((total, b) => total + centavos(b[key] ?? 0), 0);

  return (
    <section className="card">
      <div>
        <h2>Pay and benefits</h2>
        <p className="muted">Managers can&apos;t see this section.</p>
      </div>
      <div className="row between">
        <div>
          <span className="muted">Hourly wage</span><br />
          {now ? <><strong className="money">{peso(centavos(now.hourly_rate))}</strong>{now.kind === "training" && <> <span className="tag">Training</span></>}</> : <strong>Not set</strong>}
          {next && <><br /><span className="muted">{wage(next)}</span></>}
        </div>
        <WageButton employeeId={employeeId} label={rates.length ? "Change wage" : "Set wage"}
          startsOn={rates.length ? today : dateHired ?? today} />
      </div>
      {rates.length > 0 && (
        <details className="more">
          <summary>All wages ({rates.length})</summary>
          <ul className="records">
            {rates.map((r) => <li key={r.id}><span>{wage(r)}</span><RemoveWageButton employeeId={employeeId} id={r.id} wage={wage(r)} /></li>)}
          </ul>
        </details>
      )}
      <details className="more">
        <summary>SSS, PhilHealth and Pag-IBIG</summary>
        <p className="muted">Leave the amounts empty and payslips compute them from the month&apos;s pay. Type a monthly amount in pesos only to use that instead, or 0 for none.</p>
        <BenefitsForm employeeId={employeeId} saved={data} />
      </details>
      {data.some((b) => b.employee_share !== null || b.company_share !== null) && (
        <p className="muted">Set monthly amounts: employee {peso(sum("employee_share"))}, company {peso(sum("company_share"))}</p>
      )}
    </section>
  );
}
