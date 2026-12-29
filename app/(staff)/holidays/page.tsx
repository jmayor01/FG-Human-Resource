import type { Holiday } from "@/lib/pay";
import { requireHr } from "@/lib/supabase";
import { longDay, manilaDate } from "@/lib/time";
import { AddHolidayForm, RemoveHolidayButton, RemoveTypeButton, TypeButton, type HolidayType } from "./HolidayForms";

export default async function HolidaysPage() {
  const { supabase } = await requireHr();
  const [types, holidays] = await Promise.all([
    supabase.from("holiday_types").select("id, name, percent").order("percent", { ascending: false }).returns<HolidayType[]>(),
    supabase.from("holidays").select("id, day, name, percent, type_id, type:holiday_types(name)").order("day")
      .returns<(Holiday & { id: string; type_id: string })[]>(),
  ]);
  const error = types.error ?? holidays.error;
  if (error) throw error;
  const today = manilaDate();
  const coming = holidays.data!.filter((h) => h.day >= today);
  const past = holidays.data!.filter((h) => h.day < today).reverse();
  const list = (rows: typeof coming) => (
    <ul className="records">
      {rows.map((h) => (
        <li key={h.id}>
          <span><strong>{h.name}</strong><br />{longDay(h.day)}<br /><span className="muted">{h.type.name} · {h.percent}%</span></span>
          <RemoveHolidayButton id={h.id} name={h.name} past={h.day < today} />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <h1>Holidays</h1>
      <div className="split">
      <aside>
        <AddHolidayForm types={types.data!} />
        <p className="muted">A shift counts for the day it started. Holiday pay for employees who did not work is not computed yet.</p>
      </aside>
      <div className="stack">
      <section className="card">
        <h2>Coming holidays</h2>
        {coming.length ? list(coming) : <p className="muted">None added yet.</p>}
        {past.length > 0 && <details className="more"><summary>Past holidays ({past.length})</summary>{list(past)}</details>}
      </section>
      <section className="card">
        <div>
          <h2>Holiday types</h2>
          <p className="muted">How much of the hourly wage is paid for hours worked on the holiday.</p>
        </div>
        <ul className="records">
          {types.data!.map((t) => (
            <li key={t.id}>
              <span><strong>{t.name}</strong><br />{t.percent}% of hourly wage</span>
              <span className="row links">
                <TypeButton type={t} />
                {!holidays.data!.some((h) => h.type_id === t.id) && <RemoveTypeButton type={t} />}
              </span>
            </li>
          ))}
        </ul>
        <TypeButton />
      </section>
      </div>
      </div>
    </>
  );
}
