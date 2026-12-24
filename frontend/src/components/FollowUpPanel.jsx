import { CalendarPlus, Check, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { approveFollowUp, discardFollowUp, errorMessage, getDoctorFreeTimes, prepareFollowUp } from "../api/index.js";
import { showDates, showTime } from "../dates.js";

const Step = ({ step }) => (
  <li className="flex gap-3">
    {step.ok ? (
      <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />
    ) : (
      <X aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
    )}
    <div className="min-w-0">
      <p className={step.ok ? "text-slate-800" : "text-amber-800"}>
        {step.text}
        {!step.ok && `: ${showDates(step.result)}`}
      </p>
      <details className="text-xs text-slate-500">
        <summary className="cursor-pointer">Tool: {step.tool}</summary>
        <pre className="mt-1 whitespace-pre-wrap break-words rounded bg-slate-100 p-2">
          {`Input: ${JSON.stringify(step.input)}\nResult: ${JSON.stringify(step.result)}`}
        </pre>
      </details>
    </div>
  </li>
);

const FIELD = "rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900";

const Draft = ({ draft, onDone }) => {
  const isReminder = draft.kind === "reminder";
  const [day, setDay] = useState(draft.date ?? "");
  const [at, setAt] = useState(draft.time?.slice(11) ?? "");
  const [times, setTimes] = useState([]);
  const [note, setNote] = useState(draft.lines.map((line) => line.text).join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const loadTimes = useCallback(async () => {
    if (isReminder || !day) {
      return;
    }
    try {
      const free = (await getDoctorFreeTimes(day)).data.free_times;
      setTimes(free);
      setAt((current) => (free.includes(current) ? current : ""));
    } catch (err) {
      setTimes([]);
      setAt("");
      setError(errorMessage(err));
    }
  }, [isReminder, day]);

  useEffect(() => {
    loadTimes();
  }, [loadTimes]);

  const decide = async (request) => {
    setBusy(true);
    setError(null);
    try {
      onDone((await request()).data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      loadTimes(); // the time may have been taken
    }
  };

  const when = isReminder ? showTime(draft.time) : day && at ? showTime(`${day} ${at}`) : "[choose a date and time]";

  return (
    <form
      className="mt-4 space-y-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-800"
      onSubmit={(event) => {
        event.preventDefault();
        decide(() => approveFollowUp(draft.id, {
          ...(isReminder ? {} : { appointment_date: day, appointment_time: at }),
          note: note.trim() || null,
        }));
      }}
    >
      <h4 className="font-semibold text-slate-900">{isReminder ? "Draft reminder" : "Draft visit"}</h4>
      {draft.failure && (
        <p className="rounded-lg bg-amber-100 p-3 text-amber-900">{draft.failure} You can finish this by hand.</p>
      )}
      <p>
        {draft.reason}{" "}
        {draft.source && <a href={`#${draft.source}`} className="font-semibold text-blue-700 underline underline-offset-2">Open the note</a>}
      </p>

      {!isReminder && (
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1">
            Date
            <input type="date" required value={day} className={FIELD}
              onChange={(event) => { setDay(event.target.value); setError(null); }} />
          </label>
          <label className="flex flex-col gap-1">
            Time
            <select required value={at} disabled={!times.length} onChange={(event) => setAt(event.target.value)} className={FIELD}>
              <option value="">{day && !times.length ? "No free times" : "Choose"}</option>
              {times.map((time) => <option key={time}>{time}</option>)}
            </select>
          </label>
        </div>
      )}

      <div className="space-y-2">
        <p className="font-semibold text-slate-900">Message</p>
        <p className="whitespace-pre-line">{draft.message.before.replace("{time}", when)}</p>
        <textarea aria-label="Extra lines for the patient" rows={3} maxLength={1000} value={note} placeholder="Add anything else for the patient"
          onChange={(event) => setNote(event.target.value)} className={`${FIELD} w-full`} />
        <p>{draft.message.after}</p>
      </div>

      {draft.plan && (
        <div className="text-xs text-slate-600">
          <p className="font-semibold">Your latest plan, to check that nothing is missing</p>
          <p className="mt-1 whitespace-pre-line">{draft.plan}</p>
        </div>
      )}
      {draft.missing.length > 0 && (
        <p className="rounded-lg bg-amber-100 p-3 text-xs text-amber-900">
          Not in the draft message: “{draft.missing.join(" ")}” Add it above if the patient should know.
        </p>
      )}
      {draft.lines.length > 0 && (
        <div className="text-xs text-slate-600">
          <p className="font-semibold">Where the extra lines come from</p>
          <ul className="mt-1 space-y-1">
            {draft.lines.map((line) => <li key={line.text}>“{line.text}” restates your plan: “{line.quote}”</li>)}
          </ul>
        </div>
      )}
      {draft.removed.length > 0 && (
        <div className="text-xs text-amber-800">
          <p className="font-semibold">Left out, because the app could not support it from the plan</p>
          <ul className="mt-1 space-y-1">{draft.removed.map((text) => <li key={text}>{showDates(text)}</li>)}</ul>
        </div>
      )}

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy || (!isReminder && !at)}
          className="rounded-xl bg-blue-600 px-5 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {isReminder ? "Approve reminder" : "Approve and book"}
        </button>
        <button type="button" disabled={busy} onClick={() => decide(() => discardFollowUp(draft.id))}
          className="rounded-xl border border-slate-300 px-5 py-2 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">
          Discard
        </button>
      </div>
    </form>
  );
};

/** An assistant that prepares a visit and a message. Only the doctor's approval books anything. */
const FollowUpPanel = ({ patientId, onChange }) => {
  const [state, setState] = useState({ steps: [] }); // { busy, steps, draft, done, error }

  const prepare = async () => {
    setState({ busy: true, steps: [] });
    try {
      const events = await prepareFollowUp(patientId, (soFar) =>
        setState({ busy: true, steps: soFar.filter((event) => event.type === "step").map((event) => event.step) })
      );
      const draft = events.find((event) => event.type === "draft")?.follow_up;
      setState({
        steps: events.filter((event) => event.type === "step").map((event) => event.step),
        draft,
        error: draft ? null : "The connection ended before the draft was ready. Nothing was booked. Please try again.",
      });
    } catch (error) {
      setState({ steps: [], error: errorMessage(error) });
    }
  };

  const { busy, steps, draft, done, error } = state;

  return (
    <section aria-labelledby="follow-up-title" className="rounded-2xl border border-cyan-200 bg-white p-4 sm:p-6 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="follow-up-title" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <CalendarPlus aria-hidden="true" className="h-5 w-5 text-cyan-700" />
          Follow-up
        </h3>
        <button type="button" onClick={prepare} disabled={busy}
          className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? "Preparing…" : draft || done ? "Prepare again" : "Prepare a follow-up"}
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Reads your latest notes, checks free times and drafts a message. Nothing is booked until you approve it, and
        messages are simulated, so nobody is contacted. The notes, without the name on file, are sent to Google Gemini.
      </p>

      <div aria-live="polite">
        {steps.length > 0 && <ol className="mt-4 space-y-2 text-sm">{steps.map((step, index) => <Step key={index} step={step} />)}</ol>}
        {busy && <p className="mt-3 text-sm text-slate-500">Working…</p>}
        {done && (
          <div className="mt-4 rounded-xl bg-green-50 p-4 text-sm text-green-900">
            <p className="font-semibold">{done.message}</p>
            {done.follow_up && (
              <>
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide">{done.follow_up.delivery}</p>
                <p className="mt-1 whitespace-pre-line">{done.follow_up.text}</p>
              </>
            )}
          </div>
        )}
      </div>
      {draft && <Draft key={draft.id} draft={draft} onDone={(result) => { setState({ steps, done: result }); onChange(); }} />}
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </section>
  );
};

export default FollowUpPanel;
