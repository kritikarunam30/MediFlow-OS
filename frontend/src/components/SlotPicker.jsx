import { useEffect, useState } from "react";

import { errorMessage, getPatientAvailableSlots } from "../api/index.js";
import { dateKey, showClock, showDates } from "../dates.js";
import { Field, fieldClass } from "./ui.jsx";

const lastDay = () => {
  const day = new Date();
  day.setMonth(day.getMonth() + 3);
  return dateKey(day);
};

/**
 * A date and the doctor's free times on it. Raise `attempt` to load the times again, for
 * example after somebody else took the chosen one.
 */
const SlotPicker = ({ doctorId, date, slot, onChange, attempt = 0 }) => {
  const [{ slots, loading, error }, setState] = useState({ slots: [] });
  const [first, last] = [dateKey(new Date()), lastDay()];
  const bookable = !!doctorId && date >= first && date <= last; // while a year is typed, it is 0002 or 0020

  useEffect(() => {
    setState({ slots: [], loading: bookable });
    if (!bookable) return undefined;

    let current = true; // ignore an answer for a doctor or date no longer chosen
    getPatientAvailableSlots(doctorId, date)
      .then(({ data }) => current && setState({ slots: data.available_slots }))
      .catch((err) => current && setState({ slots: [], error: errorMessage(err) }));
    return () => {
      current = false;
    };
  }, [doctorId, date, bookable, attempt]);

  const hint =
    error ??
    (!doctorId ? "Choose a doctor to see free times."
      : !bookable ? `Choose a date from today to ${showDates(last)} to see free times.`
        : loading ? "Loading free times…"
          : !slots.length ? "No free times on this day. Please choose another date." : null);

  return (
    <div className="space-y-5">
      <Field label="Date" className="max-w-xs">
        <input type="date" value={date} min={first} max={last} required className={fieldClass}
          onChange={(event) => onChange({ date: event.target.value, slot: "" })} />
      </Field>
      <fieldset>
        <legend className="text-sm font-semibold">Time</legend>
        <p aria-live="polite" className={`text-sm ${error ? "text-red-700" : "text-ink-muted"} ${hint ? "mt-1.5" : ""}`}>{hint}</p>
        {slots.length > 0 && (
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {slots.map((time) => (
              <label key={time} className="relative">
                <input type="radio" name="slot" value={time} checked={slot === time} required className="peer sr-only"
                  onChange={() => onChange({ date, slot: time })} />
                <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line-strong text-sm font-semibold hover:bg-brand-soft peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
                  {showClock(time)}
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
    </div>
  );
};

export default SlotPicker;
