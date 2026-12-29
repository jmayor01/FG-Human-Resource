import Link from "next/link";
import { DayRows } from "@/components/DayRows";
import { Avatar } from "@/components/Icon";
import { PeriodPicker } from "@/components/PeriodPicker";
import { StorePicker } from "@/components/StorePicker";
import { dtrState, getDtrs, isCurrent, printOf, type DtrState } from "@/lib/dtr";
import { getShifts, readRange } from "@/lib/report";
import { isHr, ROLE_NAME, type Role } from "@/lib/roles";
import { getStores } from "@/lib/stores";
import { requireStaff } from "@/lib/supabase";
import { addDays, hours, longDay, manilaClock, manilaDate, manilaTime, rangeName, shortDay } from "@/lib/time";
import { BreakSteps } from "../attendance/AttendanceForms";
import { ApproveButton, SendBackButton, SubmitButton } from "./DtrForms";

const TAG: Record<DtrState, [string, string]> = {
  fix: ["warn", "Record missing"], working: ["", "Still at work"], check: ["warn", "Break to check"],
  open: ["warn", "To submit"], submitted: ["warn", "Waiting for HR"], approved: ["good", "Approved"],
};
type Props = { searchParams: Promise<{ from?: string; to?: string; store?: string; who?: string }> };

/** The daily time records of a pay period. A manager checks and submits them, and then HR approves them. */
export default async function DtrPage({ searchParams }: Props) {
  const { supabase, staff } = await requireStaff();
  const asked = await searchParams;
  const range = readRange(asked), today = manilaDate();
  const [shifts, dtrs, { stores, store }, users] = await Promise.all([
    getShifts(supabase, range.from, range.to), getDtrs(supabase, range), getStores(supabase, asked.store),
    supabase.from("staff").select("user_id, full_name, role"),
  ]);
  if (users.error) throw users.error;
  const nameOf = (id: string | null) => {
    const user = users.data.find((u) => u.user_id === id);
    return user ? user.full_name || ROLE_NAME[user.role as Role] : "unknown";
  };
  const canSubmit = staff.role !== "hr", canApprove = isHr(staff.role);
  // What this person can do now comes first.
  const order: DtrState[] = canSubmit && canApprove ? ["submitted", "check", "open", "fix", "working", "approved"]
    : canApprove ? ["submitted", "fix", "check", "open", "working", "approved"] : ["check", "open", "fix", "working", "submitted", "approved"];
  const people = [...Map.groupBy(shifts, (s) => s.employeeId)].map(([id, mine]) => {
    const dtr = dtrs.get(id), sum = (key: "minutes" | "rest" | "overtime") => mine.reduce((total, s) => total + (s[key] ?? 0), 0);
    return {
      id, shifts: mine, dtr, state: dtrState(mine, dtr), seen: { id, print: printOf(mine) }, name: mine[0].name, no: mine[0].employeeNo,
      days: new Set(mine.map((s) => s.day)), minutes: sum("minutes"), rest: sum("rest"), overtime: sum("overtime"),
      checks: mine.filter((s) => s.check), changed: !!dtr?.submitted_at && !isCurrent(mine, dtr),
    };
  }).filter((p) => !store || p.shifts.some((s) => s.storeId === store.id)).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
  const count = (...states: DtrState[]) => people.filter((p) => states.includes(p.state)).length;
  const open = people.filter((p) => p.state === "open"), early = range.to >= today;
  // Those with a break to approve are opened one by one.
  const plain = people.filter((p) => p.state === "submitted" && p.checks.length === 0);
  const last = range.to < today ? range.to : today;
  const dates: string[] = [];
  for (let day = range.from; day <= last; day = addDays(day, 1)) dates.push(day);
  const many = (n: number) => (n === 1 ? "1 DTR" : `${n} DTRs`);

  return (
    <>
      <div>
        <h1>DTR approval</h1>
        <p><strong>{longDay(range.from)}</strong> to <strong>{longDay(range.to)}</strong></p>
        <p className="muted">
          {canSubmit && canApprove ? "Check each daily time record and submit it. Then HR approves it, and the payslip can be finished."
            : canSubmit ? "Check each daily time record, then submit it to HR." : "Approve what the managers submitted. Then the payslip can be finished."}
        </p>
      </div>
      <div className="toolbar">
        <StorePicker stores={stores} store={store} />
        <PeriodPicker path="/dtr" range={range} keep={store && { store: store.id }} />
      </div>
      {people.length === 0 ? <p className="card muted">No attendance{store && ` at ${store.name}`} in these dates.</p> : (
        <>
          <div className="stats">
            <div><strong>{count("fix", "check", "working")}</strong>Not ready</div>
            <div><strong>{count("open")}</strong>To submit</div>
            <div><strong>{count("submitted")}</strong>Waiting for HR</div>
            <div><strong>{count("approved")} of {people.length}</strong>Approved</div>
          </div>
          {((canSubmit && open.length > 1) || (canApprove && plain.length > 1)) && (
            <div className="row">
              {canSubmit && open.length > 1 && <SubmitButton range={range} seen={open.map((p) => p.seen)} label={`Submit all ${open.length} that are ready`} what={many(open.length)} early={early} />}
              {canApprove && plain.length > 1 && <ApproveButton range={range} seen={plain.map((p) => p.seen)} label={`Approve all ${plain.length}`} what={many(plain.length)} />}
            </div>
          )}
          <ul className="list report">
            {people.map((p) => {
              const [tone, label] = TAG[p.state], first = p.name.split(", ")[1] ?? p.name;
              const absent = dates.filter((day) => !p.days.has(day)), missing = p.shifts.filter((s) => s.status.startsWith("no_"));
              return (
                <li key={p.id}>
                  <details className="person" open={asked.who === p.id || undefined}>
                    <summary>
                      <Avatar first={first} last={p.name} />
                      <span className="grow nameline">
                        <span><strong>{p.name}</strong><br />
                        <span className="muted">{p.days.size === 1 ? "1 day" : `${p.days.size} days`} · {hours(p.minutes)}{p.rest > 0 && ` · ${hours(p.rest)} breaks`}{p.overtime > 0 && ` · ${hours(p.overtime)} overtime`}</span></span>
                        <span className={`tag ${tone}`}>{p.state === "open" && p.dtr?.sent_back ? "Sent back" : p.state === "open" && p.changed ? "Submit again" : label}</span>
                      </span>
                    </summary>
                    <div className="stack">
                      {p.dtr?.sent_back && <p className="warning"><strong>HR sent it back:</strong> {p.dtr.sent_back} ({nameOf(p.dtr.sent_back_by)})</p>}
                      {p.changed && <p className="warning"><strong>The attendance changed after this was submitted.</strong> A manager has to check and submit it again.</p>}
                      {missing.map((s) => (
                        <p className="warning" key={s.timeIn ?? s.timeOut}>
                          A record is missing on <Link href={`/attendance?day=${s.day}&who=${p.id}`}>{shortDay(s.day)}</Link>. {canApprove ? "Open the day to add it." : "Tell HR the right time, so they can add it."}
                        </p>
                      ))}
                      {p.checks.map((s) => (
                        <div key={s.day}>
                          <strong>{shortDay(s.day)}</strong>, {manilaClock(p.shifts.find((x) => x.day === s.day)!.timeIn!)} – {manilaClock(s.timeOut!)}
                          <BreakSteps employeeId={p.id} day={s.day} check={s.check!} startedAt={p.shifts.find((x) => x.day === s.day)!.timeIn!} by={nameOf(s.check!.by)} canCheck={canSubmit} canApprove={canApprove && p.state !== "submitted"} waits={canApprove ? "Approved together with this DTR" : undefined} />
                        </div>
                      ))}
                      <table>
                        <thead><tr><th>Date</th><th>In</th><th>Out</th><th className="num wide">Breaks</th><th className="num">Hours</th></tr></thead>
                        <tbody><DayRows shifts={p.shifts} link={(day) => `/attendance?day=${day}&who=${p.id}`} /></tbody>
                        <tfoot><tr><td colSpan={3}>Total{p.rest > 0 && <span className="phone"><br /><span className="muted">{hours(p.rest)} breaks</span></span>}</td><td className="num wide">{hours(p.rest)}</td><td className="num">{hours(p.minutes)}{p.overtime > 0 && <><br /><span className="muted">{hours(p.overtime)} overtime</span></>}</td></tr></tfoot>
                      </table>
                      {absent.length > 0 && <p className="muted">No record on: {absent.map(shortDay).join("; ")}.</p>}
                      {p.dtr?.submitted_at && <p className="muted">Submitted by {nameOf(p.dtr.submitted_by)}, {manilaTime(p.dtr.submitted_at)}.{p.dtr.approved_at && ` Approved by ${nameOf(p.dtr.approved_by)}, ${manilaTime(p.dtr.approved_at)}.`}</p>}
                      <div className="row">
                        {p.state === "open" && canSubmit && <SubmitButton range={range} seen={[p.seen]} label="Submit to HR" what={`${first}'s DTR`} early={early} />}
                        {p.state === "submitted" && canApprove && <ApproveButton range={range} seen={[p.seen]} label={p.checks.length ? "Approve DTR and break" : "Approve DTR"} what={`${first}'s DTR`} />}
                        {["submitted", "approved"].includes(p.state) && canApprove && <SendBackButton range={range} id={p.id} what={`${first}'s DTR`} />}
                      </div>
                      {p.state === "open" && !canSubmit && <p className="muted">A manager has to submit it first.</p>}
                      {p.state === "submitted" && !canApprove && <p className="muted">HR has to approve it now.</p>}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          <p className="muted">A DTR is for one employee and {rangeName(range)}. Pay with the same dates, because the payslip needs a DTR of exactly these dates.</p>
        </>
      )}
    </>
  );
}
