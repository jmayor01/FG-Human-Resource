import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Payslip } from "@/components/Payslip";
import { getSlips, onPayroll } from "@/lib/payslip";
import { readRange } from "@/lib/report";
import { requireHr } from "@/lib/supabase";
import { longDay, manilaDate, manilaTime, rangeName } from "@/lib/time";
import { NotPaidButton, PaidButton, PrintSlips, RemoveDraftButton, ReopenButton, SlipForm } from "../SlipForms";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> };

export default async function PayslipPage({ params, searchParams }: Props) {
  const { supabase } = await requireHr();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const range = readRange(await searchParams);
  const all = await getSlips(supabase, range);
  const found = all.find((e) => e.person.id === id);
  if (!found) notFound();
  const { person, row, others, now, entries, problems, shares, owed } = found;
  // The same order as on the payroll page.
  const list = onPayroll(all), at = list.indexOf(found);
  const step = (e: typeof found | undefined, label: string) => e
    ? <Link className="btn plain" href={`/payslips/${e.person.id}?from=${range.from}&to=${range.to}`} title={`${e.person.first_name} ${e.person.last_name}`}>{label}</Link>
    : <span className="btn plain off" aria-hidden>{label}</span>;
  const changed = row?.final && (row.final.gross !== now.gross || row.final.basic !== now.basic || row.final.training !== now.training);
  const blocked = !row && others.length > 0;

  return (
    <>
      <Link className="backlink noprint" href={`/payslips?from=${range.from}&to=${range.to}`}><Icon name="back" />Payroll</Link>
      <div className="row between noprint">
        <div><h1>{person.first_name} {person.last_name}</h1><p className="muted">{rangeName(range)}, {range.to.slice(0, 4)}</p></div>
        <div className="row">{step(list[at - 1], "Previous")}{step(at < 0 ? undefined : list[at + 1], "Next")}</div>
      </div>
      {blocked ? (
        <div className="warning">
          <strong>Some of these days are already on another payslip.</strong> One day can only be paid once.
          {others.map((o) => <p key={o.id}><Link href={`/payslips/${id}?from=${o.from_day}&to=${o.to_day}`}>Open the payslip of {rangeName({ from: o.from_day, to: o.to_day })}</Link></p>)}
        </div>
      ) : (
        <>
          {row?.final ? (
            <p className="success noprint">Finished on {manilaTime(row.finished_at!)}. It stays like this, also if attendance or wages change.{row.paid_on && <strong>Paid on {longDay(row.paid_on)}.</strong>}</p>
          ) : problems.map((p) => <p className="warning noprint" key={p}>{p}</p>)}
          {changed && <p className="warning noprint"><strong>Attendance, wages or holidays changed after this was finished.</strong> Reopen it to use the new numbers.</p>}
          {row?.final ? (
            <>
              <div className="row noprint">
                <PrintSlips label="Print or save as PDF" />
                {row.paid_on ? <NotPaidButton id={row.id} /> : <PaidButton ids={[row.id]} today={manilaDate()} label="Mark as paid" />}
                <ReopenButton id={row.id} />
              </div>
              <Payslip slip={row.final} />
            </>
          ) : (
            <div className="split slipform">
              <div className="stack">
                <Payslip slip={now} draft />
                {row && <div className="noprint"><RemoveDraftButton id={row.id} /></div>}
              </div>
              <SlipForm key={id} employeeId={id} range={range} entries={entries} shares={shares} owed={owed} />
            </div>
          )}
        </>
      )}
    </>
  );
}
