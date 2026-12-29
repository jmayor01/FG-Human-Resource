import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Payslip } from "@/components/Payslip";
import { getSlips } from "@/lib/payslip";
import { readRange } from "@/lib/report";
import { requireHr } from "@/lib/supabase";
import { rangeName } from "@/lib/time";
import { PrintSlips } from "../SlipForms";

export default async function PrintPayslipsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { supabase } = await requireHr();
  const range = readRange(await searchParams);
  const slips = (await getSlips(supabase, range)).flatMap((e) => e.row?.final ?? []);
  return (
    <>
      <Link className="backlink noprint" href={`/payslips?from=${range.from}&to=${range.to}`}><Icon name="back" />Payslips</Link>
      <h1 className="noprint">Finished payslips, {rangeName(range)}</h1>
      {slips.length === 0 ? <p className="card muted">No payslip is finished for these dates.</p> : <PrintSlips label={`Print all ${slips.length}`} />}
      {slips.map((s) => <Payslip key={s.no} slip={s} />)}
    </>
  );
}
