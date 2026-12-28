const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Rewrite every 2026-12-02 in a text as 2 Dec 2026. */
export const showDates = (text) =>
  String(text ?? "").replace(/\b(\d{4})-(0[1-9]|1[0-2])-(\d{2})\b/g, (_, year, month, day) => `${Number(day)} ${MONTHS[month - 1]} ${year}`);

/** Show "09:00" or "04:30 PM" as 9:00 AM or 4:30 PM. */
export const showClock = (value) => {
  const [, hours, minutes, half] = /^(\d{1,2}):(\d{2})(?: ([AP]M))?$/.exec(value);
  return `${hours % 12 || 12}:${minutes} ${half ?? (hours < 12 ? "AM" : "PM")}`;
};

const inWords = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

/** Show "2027-03-01 09:00" as Monday, 1 March 2027 at 9:00 AM, the way the server writes it. */
export const showTime = (value) => {
  const [day, time] = value.split(" ");
  return `${inWords(day, { weekday: "long" })}, ${inWords(day, { day: "numeric", month: "long", year: "numeric" })} at ${showClock(time)}`;
};

/** Show 65 minutes as 1 h 5 min. */
export const showWait = (minutes) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

/** A Date as 2026-12-24, in local time: toISOString() would give yesterday before 5:30 AM in India. */
export const dateKey = (date) => date.toLocaleDateString("en-CA");

/** Show 2026-12-24 as Today, Tomorrow or Thu, 24 Dec 2026. */
export const showDay = (day) => {
  const now = new Date();
  if (day === dateKey(now)) return "Today";
  if (day === dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return "Tomorrow";
  return `${inWords(day, { weekday: "short" })}, ${showDates(day)}`;
};
