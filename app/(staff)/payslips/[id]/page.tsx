import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Payslip } from "@/components/Payslip";
import { getContributions, getSlips, slipProblems } from "@/lib/payslip";
import { readRange } from "@/lib/report";
import { requireHr } from "@/lib/supabase";
import { manilaTime, rangeName } from "@/lib/time";
import { PrintSlips, RemoveDraftButton, ReopenButton, SlipForm } from "../SlipForms";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> };

export default async function PayslipPage({ params, searchParams }: Props) {
  const { supabase } = await requireHr();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const range = readRange(await searchParams);
  const [[found], shares] = await Promise.all([getSlips(supabase, range, id), getContributions(supabase, id, range)]);
  if (!found) notFound();
  const { person, shifts, row, others, build } = found;
  // A new payslip starts with the contributions that are still to be taken this month.
  const entries = row?.entries ?? Object.fromEntries(Object.entries(shares).map(([kind, s]) => [kind, s.left]));
  const now = build(entries);
  const problems = slipProblems(shifts, now);
  const changed = row?.final && (row.final.gross !== now.gross || row.final.basic !== now.basic || row.final.training !== now.training);
  const blocked = !row && others.length > 0;

  return (
    <>
      <Link className="backlink noprint" href={`/payslips?from=${range.from}&to=${range.to}`}><Icon name="back" />Payslips</Link>
      <h1 className="noprint">{person.first_name} {person.last_name}</h1>
      {blocked ? (
        <div className="warning">
          <strong>Some of these days are already on another payslip.</strong> One day can only be paid once.
          {others.map((o) => <p key={o.id}><Link href={`/payslips/${id}?from=${o.from_day}&to=${o.to_day}`}>Open the payslip of {rangeName({ from: o.from_day, to: o.to_day })}</Link></p>)}
        </div>
      ) : (
        <>
          {row?.final ? (
            <p className="success noprint">Finished on {manilaTime(row.finished_at!)}. It stays like this, also if attendance or wages change.</p>
          ) : problems.map((p) => <p className="warning noprint" key={p}>{p}</p>)}
          {changed && <p className="warning noprint"><strong>Attendance, wages or holidays changed after this was finished.</strong> Reopen it to use the new numbers.</p>}
          <Payslip slip={row?.final ?? now} draft={!row?.final} />
          {row?.final
            ? <div className="row noprint"><PrintSlips label="Print or save as PDF" /><ReopenButton id={row.id} /></div>
            : <SlipForm employeeId={id} range={range} entries={entries} shares={shares} />}
          {row && !row.final && <div className="noprint"><RemoveDraftButton id={row.id} /></div>}
        </>
      )}
    </>
  );
}
