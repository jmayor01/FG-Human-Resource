/** The Philippines has one time zone and no daylight saving. */
const timeZone = "Asia/Manila";

export const manilaTime = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { timeZone, dateStyle: "medium", timeStyle: "short" });

export const manilaClock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-PH", { timeZone, timeStyle: "short" });

/** The date in the Philippines, as YYYY-MM-DD. */
export const manilaDate = (date = new Date()) => date.toLocaleDateString("en-CA", { timeZone });

export const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** A YYYY-MM-DD date as people read it. */
export const longDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });

export const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

export const hours = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;

/** Two dates without weekdays, such as Dec 1 – 15. */
export const rangeName = ({ from, to }: { from: string; to: string }) => {
  const monthDay = (day: string) => shortDay(day).split(", ")[1];
  return `${monthDay(from)} – ${from.slice(0, 7) === to.slice(0, 7) ? Number(to.slice(8)) : monthDay(to)}`;
};
