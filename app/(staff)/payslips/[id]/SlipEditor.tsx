"use client";
import { useState } from "react";
import { Payslip } from "@/components/Payslip";
import { useKeptForm } from "@/components/useKeptForm";
import { peso } from "@/lib/pay";
import {
  buildSlip, DAY_HOURS, DEDUCTIONS, EXTRAS, hoursOver, OVERTIME_PERCENT, readEntry, slipProblems, TIME_ROWS, worth, type Entries,
} from "@/lib/payslip";
import type { Range, Shift } from "@/lib/report";
import { saveSlip } from "../actions";
import { RemoveDraftButton } from "../SlipForms";

type Props = {
  person: { id: string; employee_no: string; first_name: string; last_name: string };
  range: Range;
  shifts: Shift[];
  /** Names of the holiday types. */
  types: string[];
  /** The hourly wage at the end of these dates, in centavos. */
  wage: number;
  entries: Entries;
  /** The monthly contributions, and what other payslips of the month already took. */
  shares: Record<string, { share: number; already: number }>;
  /** Cash advances still to repay. */
  owed: number;
  draftId?: string;
};
type TimeRow = (typeof TIME_ROWS)[number];

const toText = (amount: number) => (amount ? (amount / 100).toFixed(2) : "");
const FIELDS = [...TIME_ROWS.flatMap((r) => [`${r.key}_qty`, r.key]), ...EXTRAS.map((r) => r.key), ...DEDUCTIONS.map((r) => r.key)];
const toTexts = (entries: Entries) =>
  Object.fromEntries(FIELDS.map((f) => [f, f.endsWith("_qty") ? String(entries[f] || "") : toText(entries[f] ?? 0)]));

/** The payslip beside its form. It follows every key that is typed. */
export function SlipEditor({ person, range, shifts, types, wage, entries, shares, owed, draftId }: Props) {
  const [state, submit, pending] = useKeptForm(saveSlip.bind(null, person.id, range), null, (r) => !!r?.error);
  const [texts, setTexts] = useState(() => toTexts(entries));
  // Removing the draft brings back what is filled in at first.
  const [lastDraft, setLastDraft] = useState(draftId);
  if (lastDraft !== draftId) {
    setLastDraft(draftId);
    if (!draftId) setTexts(toTexts(entries));
  }

  const typed: Entries = {};
  for (const field of FIELDS) {
    const value = readEntry(field, texts[field]);
    if (value) typed[field] = value;
  }
  const slip = buildSlip(person, range, shifts, types, typed);
  const problems = slipProblems(shifts, slip);
  const unsaved = !!draftId && FIELDS.some((f) => (typed[f] ?? 0) !== (entries[f] ?? 0));
  const worked = shifts.reduce((sum, s) => sum + (s.minutes ?? 0), 0) / 60;
  const over = hoursOver(shifts);

  /** Lates, undertime and absences are already unpaid, so nothing is filled in for them. */
  const computed = (row: TimeRow, quantity: string) => (row.minus ? 0 : worth(row, readEntry(`${row.key}_qty`, quantity) ?? 0, wage));
  const set = (field: string, text: string) => setTexts((before) => ({ ...before, [field]: text }));
  const setQuantity = (row: TimeRow, text: string) => setTexts((before) => {
    // An amount that HR typed stays. One that the app filled in follows the quantity.
    const mine = before[row.key].trim() !== "" && readEntry(row.key, before[row.key]) !== computed(row, before[`${row.key}_qty`]);
    return { ...before, [`${row.key}_qty`]: text, ...(row.minus || mine ? {} : { [row.key]: toText(computed(row, text)) }) };
  });

  const box = (field: string, label: string, change: (text: string) => void, hint?: React.ReactNode) => (
    <div className="field" key={field}>
      <label className="field">{label}
        <input name={field} inputMode={field === "adjustment" ? "text" : "decimal"} autoComplete="off" placeholder={field.endsWith("_qty") ? "0" : "0.00"}
          value={texts[field]} onChange={(e) => change(e.target.value)} aria-invalid={readEntry(field, texts[field]) === undefined || undefined} />
      </label>
      {hint && <span className="muted">{hint}</span>}
    </div>
  );
  const amount = (field: string, label: string, hint?: React.ReactNode) => box(field, label, (text) => set(field, text), hint);
  const shareHint = (key: string) => {
    if (key === "cash") return (typed.cash ?? 0) > owed ? <span className="bad">{owed > 0 ? `Only ${peso(owed)} is left to repay` : "No cash advance to repay"}</span> : owed > 0 ? `${peso(owed)} left to repay` : "No cash advance to repay";
    const of = shares[key];
    return of && (of.share === 0 ? "No monthly amount set" : `${peso(of.share)} a month${of.already ? `, ${peso(of.already)} on another payslip` : ""}`);
  };
  const quantityHint = (row: TimeRow) => {
    if (row.key !== "ot") return undefined;
    if ((typed.ot_qty ?? 0) > worked) return <span className="bad">More than the {worked.toFixed(2)} hours worked</span>;
    if (over > 0 && typed.ot_qty !== over) return <>Over {DAY_HOURS} hours a day, with breaks: {over} h <button type="button" className="linklike" onClick={() => setQuantity(row, String(over))}>Use {over} hours</button></>;
  };
  const amountHint = (row: TimeRow) => {
    const quantity = typed[`${row.key}_qty`] ?? 0;
    if (!quantity) return undefined;
    if (!wage) return "Set the wage to compute this";
    if (row.minus) return `${peso(worth(row, quantity, wage))} is already unpaid`;
    const auto = worth(row, quantity, wage);
    const how = row.key === "ot" ? `${quantity} h × ${peso(wage)} × ${OVERTIME_PERCENT}%` : `${quantity} × ${DAY_HOURS} h × ${peso(wage)}`;
    return typed[row.key] === auto ? how
      : <>{how} = {peso(auto)} <button type="button" className="linklike" onClick={() => set(row.key, toText(auto))}>Use {peso(auto)}</button></>;
  };

  return (
    <>
      {problems.map((p) => <p className="warning noprint" key={p}>{p}</p>)}
      <div className="split slipform">
        <div className="stack">
          <Payslip slip={slip} draft />
          {draftId && <div className="noprint"><RemoveDraftButton id={draftId} /></div>}
        </div>
        <form onSubmit={submit} className="card noprint">
          <h2>Fill in the payslip</h2>
          <p className="muted">Hours, wages and holidays are filled in from attendance. The payslip changes as you type. Amounts are in pesos.</p>
          <fieldset>
            <legend>Compensation</legend>
            <div className="grid2">{EXTRAS.map((r) => amount(r.key, r.name, r.key === "adjustment" ? "Type a minus, such as -50, to take off." : undefined))}</div>
          </fieldset>
          <fieldset>
            <legend>Deductions</legend>
            <div className="grid2">{DEDUCTIONS.map((r) => amount(r.key, r.name, shareHint(r.key)))}</div>
          </fieldset>
          <fieldset>
            <legend>Overtime, leave and lates</legend>
            <p className="muted">Type the hours or days and the pay is computed. You can still change it.
              Overtime hours are already in the regular hours, so only the extra is added. Time not worked is already unpaid, so deduct only something more.</p>
            {TIME_ROWS.map((r) => (
              <div className="pair" key={r.key} role="group" aria-label={r.name}>
                {box(`${r.key}_qty`, `${r.name.replace(/ \(.*| hrs$/, "").replace("OT", "Overtime")}: ${r.unit.toLowerCase()}`, (text) => setQuantity(r, text), quantityHint(r))}
                {amount(r.key, r.minus ? "Deduct" : r.key === "ot" ? "Extra pay" : "Pay", amountHint(r))}
              </div>
            ))}
          </fieldset>
          <div className="netnow">
            <div className="row between"><span>Net pay</span><strong className="money" aria-live="polite">{slip.net < 0 ? `−${peso(-slip.net)}` : peso(slip.net)}</strong></div>
            {state?.error && <p className="error" role="alert">{state.error}</p>}
            {unsaved && !pending ? <p className="muted">Changes are not saved yet.</p> : state?.ok && !pending && <p className="success" role="status">{state.ok}</p>}
            <div className="row">
              <button className="btn plain" disabled={pending}>{pending ? "Saving…" : "Save draft"}</button>
              <button className="btn" name="finish" value="1" disabled={pending}>Finish payslip</button>
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
