import Link from "next/link";
import { Shell } from "@/components/Shell";
import { requireHr } from "@/lib/supabase";
import { addDays, manilaClock, manilaDate } from "@/lib/time";
import { AddRecordForm, CancelButton } from "./AttendanceForms";

const METHOD = { face: "Face", pin: "PIN", manual: "Added by HR" };

type Row = {
  id: string; kind: "in" | "out"; happened_at: string; location_id: string; method: keyof typeof METHOD;
  reason: string | null; voided_at: string | null; void_reason: string | null;
  employees: { first_name: string; last_name: string; employee_no: string; location_id: string | null };
  locations: { name: string };
};

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const supabase = await requireHr();
  const asked = (await searchParams).day;
  const today = manilaDate();
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const [records, employees, locations] = await Promise.all([
    supabase.from("attendance")
      .select("id, kind, happened_at, location_id, method, reason, voided_at, void_reason, employees(first_name, last_name, employee_no, location_id), locations(name)")
      .gte("happened_at", `${day}T00:00:00+08:00`).lt("happened_at", `${addDays(day, 1)}T00:00:00+08:00`)
      .order("happened_at").overrideTypes<Row[], { merge: false }>(),
    supabase.from("employees").select("id, first_name, last_name").order("last_name"),
    supabase.from("locations").select("id, name").order("name"),
  ]);
  const error = records.error ?? employees.error ?? locations.error;
  if (error) throw error;

  return (
    <Shell>
      <h1>Attendance</h1>
      <form className="row">
        <Link className="btn plain" href={`/attendance?day=${addDays(day, -1)}`}>Previous day</Link>
        <input key={day} style={{ width: "auto" }} type="date" name="day" aria-label="Day" defaultValue={day} max={today} />
        <button className="btn plain">Show</button>
        {day < today && <Link className="btn plain" href={`/attendance?day=${addDays(day, 1)}`}>Next day</Link>}
      </form>
      {records.data!.length === 0 ? <p className="card">No records on this day.</p> : (
        <ul className="list">
          {records.data!.map((r) => (
            <li key={r.id}>
              <div className="row between">
                <span className={r.voided_at ? "voided" : undefined}>
                  <strong>{manilaClock(r.happened_at)} · {r.kind === "in" ? "Time in" : "Time out"}</strong>
                  {" "}· {r.employees.last_name}, {r.employees.first_name}<br />
                  <span className="muted">
                    {r.employees.employee_no} · {r.locations.name}
                    {r.employees.location_id && r.employees.location_id !== r.location_id && " (not their usual location)"}
                    {" "}· {METHOD[r.method]}{r.reason && `: ${r.reason}`}
                  </span>
                </span>
                {r.voided_at ? <span className="tag">Cancelled: {r.void_reason}</span> : <CancelButton id={r.id} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <AddRecordForm key={day} day={day} locations={locations.data!}
        employees={employees.data!.map((e) => ({ id: e.id, name: `${e.last_name}, ${e.first_name}` }))} />
    </Shell>
  );
}
