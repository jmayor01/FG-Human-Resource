import { Avatar } from "@/components/Icon";
import { getAdvances, settle } from "@/lib/advances";
import { centavos, peso } from "@/lib/pay";
import { requireHr } from "@/lib/supabase";
import { longDay, manilaDate } from "@/lib/time";
import { AdvanceForm, RemoveAdvanceButton } from "./AdvanceForms";

export default async function AdvancesPage() {
  const { supabase } = await requireHr();
  const [people, { byEmployee, taken }] = await Promise.all([
    supabase.from("employees").select("id, employee_no, first_name, last_name, status").order("last_name").order("first_name"),
    getAdvances(supabase),
  ]);
  if (people.error) throw people.error;
  const list = people.data.filter((e) => byEmployee.has(e.id)).map((e) => ({ ...e, ...settle(byEmployee.get(e.id)!, taken.get(e.id) ?? 0), taken: taken.get(e.id) ?? 0 }))
    .sort((a, b) => Number(b.balance > 0) - Number(a.balance > 0));
  return (
    <>
      <h1>Cash advances</h1>
      <div className="split">
        <aside>
          <AdvanceForm today={manilaDate()} employees={people.data.filter((e) => e.status === "active" || byEmployee.has(e.id)).map((e) => ({ id: e.id, name: `${e.last_name}, ${e.first_name}` }))} />
        </aside>
        <div className="stack">
          <div className="stats">
            <div><strong>{peso(list.reduce((sum, e) => sum + e.balance, 0))}</strong>Still to repay</div>
            <div><strong>{list.filter((e) => e.balance > 0).length}</strong>{list.filter((e) => e.balance > 0).length === 1 ? "Employee" : "Employees"}</div>
          </div>
          {list.length === 0 ? <p className="card muted">No cash advances yet. Once you record one, payslips deduct it.</p> : (
            <ul className="list">
              {list.map((e) => (
                <li key={e.id}>
                  <details className="person">
                    <summary>
                      <Avatar first={e.first_name} last={e.last_name} />
                      <span className="grow"><strong>{e.last_name}, {e.first_name}</strong><br /><span className="muted">{e.employee_no}{e.balance > 0 && ` · ${peso(e.due)} on the next payslip`}</span></span>
                      {e.balance > 0 ? <span className="total"><strong>{peso(e.balance)}</strong><br />to repay</span> : <span className="tag good">Repaid</span>}
                    </summary>
                    <ul className="records">
                      {e.rows.map((r) => (
                        <li key={r.id}>
                          <span><strong>{r.kind === "advance" ? "Given" : "Repaid in cash"}: {peso(centavos(r.amount))}</strong><br />
                            <span className="muted">{longDay(r.day)}{r.per_payday !== null && ` · ${peso(centavos(r.per_payday))} each payslip`}{r.note && ` · ${r.note}`}</span></span>
                          <RemoveAdvanceButton employeeId={e.id} id={r.id} what={`${peso(centavos(r.amount))} of ${longDay(r.day)}, for ${e.first_name} ${e.last_name}.`} />
                        </li>
                      ))}
                      {e.taken > 0 && <li><span><strong>Taken from payslips: {peso(e.taken)}</strong><br /><span className="muted">Drafts included</span></span></li>}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
