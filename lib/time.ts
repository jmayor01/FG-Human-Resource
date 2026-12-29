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
