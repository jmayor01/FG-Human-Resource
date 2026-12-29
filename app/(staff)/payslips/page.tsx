import Link from "next/link";
import { Avatar } from "@/components/Icon";
import { PeriodPicker } from "@/components/PeriodPicker";
import { peso } from "@/lib/pay";
import { getSlips, slipProblems } from "@/lib/payslip";
import { readRange } from "@/lib/report";
import { requireHr } from "@/lib/supabase";
import { hours, longDay, rangeName } from "@/lib/time";

export default async function PayslipsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { supabase } = await requireHr();
  const range = readRange(await searchParams);
  const dates = `from=${range.from}&to=${range.to}`;
  const all = (await getSlips(supabase, range))
    .filter((e) => e.shifts.length > 0 || e.row || e.others.length > 0 || e.person.status === "active");
  const finished = all.flatMap((e) => e.row?.final ?? []);

  return (
    <>
      <h1>Payslips</h1>
      <p><strong>{longDay(range.from)}</strong> to <strong>{longDay(range.to)}</strong></p>
      <div className="stack"><PeriodPicker path="/payslips" range={range} /></div>
      <section className="card">
        <div>
          <span className="muted">{finished.length} of {all.length} finished</span><br />
          <strong className="money">{peso(finished.reduce((sum, s) => sum + s.net, 0))}</strong> <span className="muted">net pay on finished payslips</span>
        </div>
        {finished.length > 0 && <Link className="btn plain" style={{ justifySelf: "start" }} href={`/payslips/print?${dates}`}>Print finished payslips</Link>}
      </section>
      <ul className="list">
        {all.map(({ person, shifts, row, others, build }) => {
          const minutes = shifts.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
          const fix = !row?.final && slipProblems(shifts, build({})).length > 0;
          return (
            <li key={person.id}>
              <Link href={`/payslips/${person.id}?${dates}`}>
                <Avatar first={person.first_name} last={person.last_name} />
                <span className="grow">
                  <strong>{person.last_name}, {person.first_name}</strong><br />
                  <span className="muted">{person.employee_no} · {hours(minutes)}{row?.final && ` · ${peso(row.final.net)}`}</span>
                </span>
                {row?.final ? <span className="tag good">Finished</span>
                  : !row && others.length > 0 ? <span className="tag">On {rangeName({ from: others[0].from_day, to: others[0].to_day })}</span>
                  : fix ? <span className="tag warn">To fix</span>
                  : <span className="tag">{row ? "Draft" : minutes > 0 ? "Not started" : "No hours"}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
