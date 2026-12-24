import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import { dateKey, showClock, showDay } from "../dates.js";
import { Card, Empty } from "./ui.jsx";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHOWN = 2;
const control = "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-line-strong px-2 text-sm font-semibold hover:bg-slate-100 md:min-h-9 md:min-w-9";

/** Weeks of one month. Days of other months are null. */
const weeksOf = (month) => {
  const [year, index] = [month.getFullYear(), month.getMonth()];
  const blanks = Array(new Date(year, index, 1).getDay()).fill(null);
  const days = Array.from({ length: new Date(year, index + 1, 0).getDate() }, (_, day) => dateKey(new Date(year, index, day + 1)));
  const cells = [...blanks, ...days];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
};

/** A month of visits: a grid on wide screens, and a list of the days with visits on phones. */
const MonthCalendar = ({ month, onMonth, visits, loading, onRefresh }) => {
  const byDay = {};
  visits.forEach((visit) => (byDay[visit.date] ??= []).push(visit));
  const today = dateKey(new Date());
  const move = (step) => onMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));

  return (
    <Card
      title={month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={control} aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" className={`${control} px-3`} onClick={() => onMonth(new Date())}>This month</button>
          <button type="button" className={control} aria-label="Next month" onClick={() => move(1)}><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" className={control} aria-label="Refresh the calendar" onClick={onRefresh}>
            <RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      }
    >
      <table className="hidden w-full table-fixed border-collapse text-xs md:table">
        <thead>
          <tr>{DAYS.map((day) => <th key={day} scope="col" className="pb-2 font-semibold text-ink-muted">{day}</th>)}</tr>
        </thead>
        <tbody>
          {weeksOf(month).map((week, index) => (
            <tr key={index}>
              {week.map((day, weekday) => (
                <td key={weekday} className={`h-20 border border-line p-1.5 align-top ${day === today ? "bg-brand-soft" : day ? "" : "bg-slate-50"}`}>
                  {day && (
                    <p className={`font-semibold ${day === today ? "text-brand-strong" : "text-ink-muted"}`}>
                      {Number(day.slice(8))}{day === today && " Today"}
                    </p>
                  )}
                  {(byDay[day] ?? []).slice(0, SHOWN).map((visit) => (
                    <p key={visit.id} className="mt-1" title={`${showClock(visit.time)} ${visit.patient_name}`}>
                      <span className="block font-semibold">{showClock(visit.time)}</span>
                      <span className="block truncate">{visit.patient_name}</span>
                    </p>
                  ))}
                  {byDay[day]?.length > SHOWN && <p className="mt-1 text-ink-muted">+{byDay[day].length - SHOWN} more</p>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="md:hidden">
        {visits.length === 0 && <Empty>No visits this month.</Empty>}
        <ul className="divide-y divide-line">
          {Object.keys(byDay).sort().map((day) => (
            <li key={day} className="py-2">
              <p className="font-semibold">{showDay(day)}</p>
              {byDay[day].map((visit) => <p key={visit.id} className="text-sm">{showClock(visit.time)} {visit.patient_name}</p>)}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
};

export default MonthCalendar;
