import Form from "next/form";
import Link from "next/link";
import { latestPeriods, periodOf, PERIODS, type Period, type Range } from "@/lib/report";
import { manilaDate, rangeName } from "@/lib/time";

/** Weekly, twice a month, monthly or other dates. The other choices in the address are kept. */
export function PeriodPicker({ path, range, keep = {} }: { path: string; range: Range; keep?: Record<string, string> }) {
  const link = (r: Range) => `${path}?${new URLSearchParams({ from: r.from, to: r.to, ...keep })}`;
  const isShown = (r: Range) => r.from === range.from && r.to === range.to;
  const kinds = Object.keys(PERIODS) as Period[];
  // Not one of these when other dates were chosen.
  const kind = kinds.find((k) => isShown(periodOf(k, range.from)));
  const periods = latestPeriods(kind ?? "half");
  return (
    <>
      <nav className="segments" aria-label="Pay period">
        {kinds.map((k) => (
          <Link key={k} href={link(periodOf(k, manilaDate()))} aria-current={k === kind ? "true" : undefined}>{PERIODS[k]}</Link>
        ))}
      </nav>
      <div className="chips" role="group" aria-label="Dates">
        {periods.map((r) => <Link key={r.from} href={link(r)} aria-current={isShown(r) ? "true" : undefined}>{rangeName(r)}</Link>)}
      </div>
      <details className="more" open={!periods.some(isShown) || undefined}>
        <summary>Choose other dates</summary>
        <Form action={path} className="row dates" key={range.from + range.to}>
          {Object.entries(keep).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="field">From<input type="date" name="from" defaultValue={range.from} required /></label>
          <label className="field">To<input type="date" name="to" defaultValue={range.to} required /></label>
          <button className="btn plain">Show</button>
        </Form>
      </details>
    </>
  );
}
