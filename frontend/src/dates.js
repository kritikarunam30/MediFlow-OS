const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Rewrite every 2026-12-02 in a text as 2 Dec 2026. */
export const showDates = (text) =>
  String(text ?? "").replace(/\b(\d{4})-(0[1-9]|1[0-2])-(\d{2})\b/g, (_, year, month, day) => `${Number(day)} ${MONTHS[month - 1]} ${year}`);
