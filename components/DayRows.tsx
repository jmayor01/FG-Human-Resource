import Link from "next/link";
import { Fragment } from "react";
import { peso } from "@/lib/pay";
import { atWork, readDay, STATUS, type Shift } from "@/lib/report";
import { hours, manilaClock, manilaDate, shortDay } from "@/lib/time";

/** One employee's attendance, a table row for each day: date, in, out, breaks and hours. */
export function DayRows({ shifts: all, link }: { shifts: Shift[]; link: (day: string) => string }) {
  return [...Map.groupBy(all, (s) => s.day)].map(([day, shifts]) => {
    const d = readDay(shifts), { holiday } = shifts[0], pays = shifts.filter((s) => s.pay !== undefined);
    return (
      <tr key={day}>
        <td><Link href={link(day)}>{shortDay(day)}</Link><br /><span className="muted">{d.stores}</span>{holiday && <><br /><span className="muted"><strong>{holiday.name}</strong> {holiday.percent}%</span></>}</td>
        <td>{d.timeIn ? manilaClock(d.timeIn) : "—"}</td>
        <td>{d.timeOut ? <>{manilaClock(d.timeOut)}{manilaDate(new Date(d.timeOut)) !== day && <><br /><span className="muted">next day</span></>}</> : "—"}</td>
        <td className="num wide">{d.rest > 0 ? hours(d.rest) : "—"}</td>
        <td className="num">
          {hours(d.minutes)}
          {d.rest > 0 && <span className="phone"><br /><span className="muted">{hours(d.rest)} break</span></span>}
          {shifts.filter((s) => s.status !== "ok").map((s) => <Fragment key={s.timeIn ?? s.timeOut}><br /><span className={atWork(s) ? undefined : "bad"}>{STATUS[s.status]}</span></Fragment>)}
          {shifts.some((s) => s.check) && <><br /><span className="bad">No break logged</span></>}
          {d.overtime > 0 && <><br /><span className="muted">{hours(d.overtime)} overtime</span></>}
          {pays.length > 0 && <><br /><span className="muted">{peso(pays.reduce((total, s) => total + s.pay!, 0))}</span></>}
        </td>
      </tr>
    );
  });
}
