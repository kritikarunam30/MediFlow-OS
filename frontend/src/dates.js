const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Rewrite every 2026-12-02 in a text as 2 Dec 2026. */
export const showDates = (text) =>
  String(text ?? "").replace(/\b(\d{4})-(0[1-9]|1[0-2])-(\d{2})\b/g, (_, year, month, day) => `${Number(day)} ${MONTHS[month - 1]} ${year}`);

/** Show "2027-03-01 09:00" as Monday, 1 March 2027 at 9:00 AM, the way the server writes it. */
export const showTime = (value) => {
  const [day, time] = value.split(" ");
  const date = new Date(`${day}T00:00:00Z`);
  const part = (options) => date.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  const [hours, minutes] = time.split(":");
  return `${part({ weekday: "long" })}, ${date.getUTCDate()} ${part({ month: "long" })} ${date.getUTCFullYear()} at ${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
};
