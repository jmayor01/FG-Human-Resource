import Form from "next/form";
import Link from "next/link";
import { Avatar, Icon } from "@/components/Icon";
import { StorePicker } from "@/components/StorePicker";
import { atWork as isAtWork, clockMinutes, getShifts, isProblem, readDay, STATUS, type Shift } from "@/lib/report";
import { isHr, ROLE_NAME, type Role } from "@/lib/roles";
import { getStores } from "@/lib/stores";
import { requireStaff } from "@/lib/supabase";
import { addDays, hours, longDay, manilaClock, manilaDate } from "@/lib/time";
import { AddRecordButton, BreakSteps, CancelButton, DayPicker } from "./AttendanceForms";

const NAME = { work: { in: "Time in", out: "Time out" }, rest: { in: "End of break", out: "Start of break" } };
/** The record to add for a problem. */
const missingOf = (s: Shift) => s.status === "no_out" ? { kind: "out", label: "Add the missing time out" } as const
  : s.status === "no_back" ? { kind: "back", label: "Add the end of the break" } as const : { kind: "in", label: "Add the missing time in" } as const;
const STEP = { work: "Work", break: "Break", away: "Timed out" };
const METHOD = { face: "Face", pin: "PIN approved by", manual: "Added by" };

type Row = {
  id: string; employee_id: string; kind: "in" | "out"; is_break: boolean; happened_at: string; location_id: string; method: keyof typeof METHOD;
  reason: string | null; voided_at: string | null; void_reason: string | null;
  authorized_by: string | null; created_by: string | null; voided_by: string | null;
  locations: { name: string };
  attendance_photos: { taken_at: string } | null;
};
type Props = { searchParams: Promise<{ day?: string; who?: string; store?: string }> };

/** What the camera saw at a scan. Loaded only once it is on the screen. */
function Photo({ id, name, large }: { id: string; name: string; large?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={large ? "shot large" : "shot"} src={`/attendance/photo/${id}`} alt={`Photo of ${name}`} loading="lazy" />;
}

export default async function AttendancePage({ searchParams }: Props) {
  const { supabase, staff } = await requireStaff();
  const { day: asked, who: opened, store: askedStore } = await searchParams;
  const today = manilaDate();
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const [records, shifts, employees, { stores, store }, users] = await Promise.all([
    supabase.from("attendance")
      .select("id, employee_id, kind, is_break, happened_at, location_id, method, reason, voided_at, void_reason, authorized_by, created_by, voided_by, locations(name), attendance_photos(taken_at)")
      .gte("happened_at", `${day}T00:00:00+08:00`).lt("happened_at", `${addDays(day, 1)}T00:00:00+08:00`)
      .order("happened_at").order("created_at").overrideTypes<Row[], { merge: false }>(),
    // The day before too: a night shift that started then may still be going.
    getShifts(supabase, addDays(day, -1), day),
    supabase.from("employees").select("id, employee_no, first_name, last_name, status, location_id").order("last_name").order("first_name"),
    getStores(supabase, askedStore),
    supabase.from("staff").select("user_id, full_name, role"),
  ]);
  const error = records.error ?? employees.error  ?? users.error;
  if (error) throw error;
  const nameOf = (id: string | null) => {
    const user = users.data!.find((u) => u.user_id === id);
    return user ? user.full_name || ROLE_NAME[user.role as Role] : "unknown";
  };
  const link = (to: string) => `/attendance?day=${to}${store ? `&store=${store.id}` : ""}`;
  const here = (s: Shift) => !store || s.store === store.name;
  const canCorrect = isHr(staff.role);
  const options = employees.data!.map((e) => ({ id: e.id, name: `${e.last_name}, ${e.first_name}` }));

  const people = employees.data!.map((e) => ({
    ...e,
    records: records.data!.filter((r) => r.employee_id === e.id),
    shifts: shifts.filter((s) => s.employeeId === e.id && s.day === day && here(s)),
    // Only today: on an earlier day this would show who is at work now, not then.
    atWork: day === today && shifts.some((s) => s.employeeId === e.id && isAtWork(s) && here(s)),
    resting: day === today && shifts.some((s) => s.employeeId === e.id && s.status === "on_break" && here(s)),
    // Also when the shift it is marked on was at another store.
    check: shifts.find((s) => s.employeeId === e.id && s.day === day && s.check)?.check,
    startedAt: shifts.find((s) => s.employeeId === e.id && s.day === day && s.timeIn)?.timeIn,
  }));
  // At one store: who worked or recorded there. All their records of the day are listed, each with its store.
  const present = people.filter((p) => p.atWork || p.shifts.length > 0 || p.records.some((r) => !store || r.location_id === store.id));
  const absent = people.filter((p) => p.status === "active" && p.records.length === 0 && (!store || p.location_id === store.id)
    && !shifts.some((s) => s.employeeId === p.id && isAtWork(s) && day === today));
  const atWork = people.filter((p) => p.atWork).length;

  // A night shift ends on the next day.
  const clock = (time: string) => <>{manilaClock(time)}{manilaDate(new Date(time)) !== day && <span className="next">next day</span>}</>;
  const onBreak = people.filter((p) => p.atWork && p.resting).length;

  return (
    <>
      <h1>Attendance</h1>
      <div className="toolbar">
      <StorePicker stores={stores} store={store} />
      <Form action="/attendance" className="daybar">
        {store && <input type="hidden" name="store" value={store.id} />}
        <Link className="btn plain" aria-label="Previous day" href={link(addDays(day, -1))}><Icon name="back" /></Link>
        <DayPicker key={day} day={day} today={today} />
        {day < today
          ? <Link className="btn plain" aria-label="Next day" href={link(addDays(day, 1))}><Icon name="next" /></Link>
          : <span className="btn plain off" aria-hidden><Icon name="next" /></span>}
        {day !== today && <Link className="btn plain" href={link(today)}>Today</Link>}
      </Form>
      {canCorrect && <div className="end wide"><AddRecordButton key={day + store?.id} label="Add a missing record" day={day} employees={options} locations={stores} storeId={store?.id} /></div>}
      </div>

      <div className="stats">
        {day === today && <div><strong>{atWork}</strong>At work now</div>}
        {day === today && <div><strong>{onBreak}</strong>{atWork > 0 ? "Of them on break" : "On break"}</div>}
        <div><strong>{present.length}</strong>{day === today ? "Came today" : "Came"}</div>
        <div><strong>{absent.length}</strong>No record</div>
      </div>

      {present.length === 0 ? <p className="card muted">Nobody has a record{store && ` at ${store.name}`} on {longDay(day)}.</p> : (
        <div className="daylog">
        <div className="heads" aria-hidden><span /><span>Employee</span><span>Time in</span><span>Breaks</span><span>Time out</span><span>Worked</span><span>Status</span></div>
        <ul className="list">
          {present.map((p) => {
            const d = readDay(p.shifts);
            const latest = p.records.findLast((r) => r.attendance_photos);
            const problem = p.shifts.find(isProblem), missing = problem && missingOf(problem);
            return (
              <li key={p.id}>
                <details className="person" open={opened === p.id || undefined}>
                  <summary>
                    {latest ? <Photo id={latest.id} name={p.first_name} /> : <Avatar first={p.first_name} last={p.last_name} />}
                    <span className="grow">
                      <strong>{p.last_name}, {p.first_name}</strong><br />
                      <span className="muted">
                        {p.shifts.length > 0 ? d.stores
                          : p.records.some((r) => !r.voided_at) ? "Finished a shift from the day before"
                          : p.records.length > 0 ? "Cancelled records only" : "Night shift from yesterday"}
                      </span>
                    </span>
                    {p.shifts.length > 0 && (
                      <span className="cells">
                        <span><small>Time in</small>{d.timeIn ? manilaClock(d.timeIn) : <span className="bad">Missing</span>}</span>
                        <span>
                          <small>Breaks</small>
                          {d.breaks.length === 0 ? <span className="muted">None</span> : (
                            <>
                              {d.breaks.some((b) => b.missing) ? <span className="bad">Not ended</span>
                                : hours(d.rest + (p.resting ? clockMinutes(d.breaks.at(-1)!.from!, new Date().toISOString()) : 0))}
                              {d.breaks.map((b) => <span key={b.from} className="muted when">{manilaClock(b.from!)} – {b.to ? manilaClock(b.to) : b.missing ? "?" : "now"}</span>)}
                            </>
                          )}
                        </span>
                        <span><small>Time out</small>{d.timeOut ? <>{manilaClock(d.timeOut)}{manilaDate(new Date(d.timeOut)) !== day && <span className="muted when">next day</span>}</>
                          : p.atWork ? <span className="muted">Not yet</span> : <span className="bad">Missing</span>}</span>
                        <span><small>Worked</small><strong>{hours(d.minutes)}</strong>{d.overtime > 0 && <span className="muted when">{hours(d.overtime)} overtime</span>}</span>
                      </span>
                    )}
                    <span className="state">
                      {problem ? <span className="tag warn">{STATUS[problem.status]}</span>
                        : p.atWork ? <span className={p.resting ? "tag warn" : "tag good"}>{p.resting ? "On break" : "At work"}</span>
                        : p.check ? <span className="tag warn">{p.check.state === "check" ? "No break logged" : "Break to approve"}</span>
                        : p.shifts.length > 0 && <span className="tag">Complete</span>}
                    </span>
                  </summary>
                  <div className="daydetail">
                  {d.steps.length > 0 && (
                    <table className="steplist">
                      <thead><tr><th>What</th><th>From</th><th>To</th><th className="num">Time</th></tr></thead>
                      <tbody>
                        {d.steps.map((step, i) => (
                          <tr key={i} className={step.kind}>
                            <td><strong>{STEP[step.kind]}</strong>{step.place && <><br /><span className="muted">{step.place}</span></>}</td>
                            <td>{step.from ? clock(step.from) : <span className="bad">Missing</span>}</td>
                            <td>{step.to ? clock(step.to) : step.missing ? <span className="bad">Missing</span> : "Now"}</td>
                            <td className="num">{step.minutes !== null ? hours(step.minutes) : step.from && !step.missing ? hours(clockMinutes(step.from, new Date().toISOString())) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr><td colSpan={3}>Total breaks, not paid</td><td className="num">{hours(d.rest)}</td></tr>
                        <tr><td colSpan={3}>Total worked{d.overtime > 0 && <span className="muted"> · {hours(d.overtime)} is overtime</span>}</td><td className="num">{hours(d.minutes)}</td></tr>
                      </tfoot>
                    </table>
                  )}
                  <div className="stack">
                  {p.records.length > 0 && <h2 className="small">Records on this day</h2>}
                  <ul className="records">
                    {p.records.map((r) => (
                      <li key={r.id}>
                        {r.attendance_photos && (
                          <a href={`/attendance/photo/${r.id}`} target="_blank" title="Open the photo"><Photo id={r.id} name={`${p.first_name} at ${manilaClock(r.happened_at)}`} large /></a>
                        )}
                        <span className={r.voided_at ? "grow voided" : "grow"}>
                          <strong>{NAME[r.is_break ? "rest" : "work"][r.kind]} {manilaClock(r.happened_at)}</strong><br />
                          <span className="muted">
                            {r.locations.name}
                            {p.location_id && p.location_id !== r.location_id && " (not their usual store)"}
                            {" "}· {METHOD[r.method]}{r.method !== "face" && ` ${nameOf(r.authorized_by ?? r.created_by)}`}{r.reason && `: ${r.reason}`}
                          </span>
                          {r.voided_at && <><br />Cancelled by {nameOf(r.voided_by)}: {r.void_reason}</>}
                        </span>
                        {!r.voided_at && canCorrect && (
                          <CancelButton id={r.id} what={`the ${manilaClock(r.happened_at)} ${NAME[r.is_break ? "rest" : "work"][r.kind].toLowerCase()}`} />
                        )}
                      </li>
                    ))}
                  </ul>
                  {p.check && p.startedAt && (
                    <BreakSteps employeeId={p.id} day={day} check={p.check} startedAt={p.startedAt} by={nameOf(p.check.by)}
                      canCheck={staff.role !== "hr"} canApprove={canCorrect} />
                  )}
                  {problem && canCorrect && (
                    <AddRecordButton label={missing!.label}
                      day={day} employees={options} locations={stores} missing={{
                        employeeId: p.id, kind: missing!.kind,
                        locationId: stores.find((l) => l.name === problem.store)?.id,
                      }} />
                  )}
                  {problem && !canCorrect && <p className="muted">Ask HR to add the missing record.</p>}
                  </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        </div>
      )}

      {absent.length > 0 && (
        <details className="card more">
          <summary>{store ? `Usually at ${store.name}, no record` : "No record"} {day === today ? "today" : "on this day"} ({absent.length})</summary>
          <p>{absent.map((p) => `${p.first_name} ${p.last_name}`).join(", ")}</p>
        </details>
      )}
      {canCorrect && <div className="row phone"><AddRecordButton key={day + store?.id} label="Add a missing record" day={day} employees={options} locations={stores} storeId={store?.id} /></div>}
    </>
  );
}
