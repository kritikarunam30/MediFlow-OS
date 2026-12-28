import { Check, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { approveFollowUp, discardFollowUp, errorMessage, getDoctorFreeTimes, prepareFollowUp } from "../api/index.js";
import { showClock, showDates, showTime } from "../dates.js";
import { Alert, Button, Card, Field, fieldClass, linkClass } from "./ui.jsx";

const Step = ({ step }) => (
  <li className="flex gap-3">
    {step.ok ? (
      <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />
    ) : (
      <X aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
    )}
    <div className="min-w-0">
      <p className={step.ok ? "" : "text-amber-800"}>
        {step.text}
        {!step.ok && `: ${showDates(step.result)}`}
      </p>
      <details className="text-xs text-ink-muted">
        <summary className="cursor-pointer">Tool: {step.tool}</summary>
        <pre className="mt-1 whitespace-pre-wrap break-words rounded bg-slate-100 p-2">
          {`Input: ${JSON.stringify(step.input)}\nResult: ${JSON.stringify(step.result)}`}
        </pre>
      </details>
    </div>
  </li>
);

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
      className="mt-4 space-y-4 rounded-lg bg-slate-50 p-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        decide(() => approveFollowUp(draft.id, {
          ...(isReminder ? {} : { appointment_date: day, appointment_time: at }),
          note: note.trim() || null,
        }));
      }}
    >
      <h3 className="text-base font-semibold">{isReminder ? "Draft reminder" : "Draft visit"}</h3>
      {draft.failure && (
        <Alert tone="warning">{draft.failure} You can finish this by hand.</Alert>
      )}
      <p>
        {draft.reason}{" "}
        {draft.source && <a href={`#${draft.source}`} className={linkClass}>Open the note</a>}
      </p>

      {!isReminder && (
        <div className="flex flex-wrap gap-3">
          <Field label="Date">
            <input type="date" required value={day} className={fieldClass}
              onChange={(event) => { setDay(event.target.value); setError(null); }} />
          </Field>
          <Field label="Time">
            <select required value={at} disabled={!times.length} onChange={(event) => setAt(event.target.value)} className={fieldClass}>
              <option value="">{day && !times.length ? "No free times" : "Choose"}</option>
              {times.map((time) => <option key={time} value={time}>{showClock(time)}</option>)}
            </select>
          </Field>
        </div>
      )}

      <div className="space-y-2">
        <p className="font-semibold">Message</p>
        <p className="whitespace-pre-line">{draft.message.before.replace("{time}", when)}</p>
        <textarea aria-label="Extra lines for the patient" rows={3} maxLength={1000} value={note} placeholder="Add anything else for the patient"
          onChange={(event) => setNote(event.target.value)} className={fieldClass} />
        <p>{draft.message.after}</p>
      </div>

      {draft.plan && (
        <div className="text-ink-muted">
          <p className="font-semibold">Your latest plan, to check that nothing is missing</p>
          <p className="mt-1 whitespace-pre-line">{draft.plan}</p>
        </div>
      )}
      {draft.missing.length > 0 && (
        <Alert tone="warning">
          Not in the draft message: “{draft.missing.join(" ")}” Add it above if the patient should know.
        </Alert>
      )}
      {draft.lines.length > 0 && (
        <div className="text-ink-muted">
          <p className="font-semibold">Where the extra lines come from</p>
          <ul className="mt-1 space-y-1">
            {draft.lines.map((line) => <li key={line.text}>“{line.text}” restates your plan: “{line.quote}”</li>)}
          </ul>
        </div>
      )}
      {draft.removed.length > 0 && (
        <div className="text-amber-800">
          <p className="font-semibold">Left out, because the app could not support it from the plan</p>
          <ul className="mt-1 space-y-1">{draft.removed.map((text) => <li key={text}>{showDates(text)}</li>)}</ul>
        </div>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || (!isReminder && !at)}>{isReminder ? "Approve reminder" : "Approve and book"}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => decide(() => discardFollowUp(draft.id))}>Discard</Button>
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
    <Card
      title="Follow-up"
      className="print:hidden"
      action={
        <Button variant={draft || done ? "secondary" : "primary"} onClick={prepare} disabled={busy}>
          {busy ? "Preparing…" : draft || done ? "Prepare again" : "Prepare a follow-up"}
        </Button>
      }
    >
      <p className="-mt-2 max-w-3xl text-sm text-ink-muted">
        Reads your latest notes, checks free times and drafts a message. Nothing is booked until you approve it, and
        messages are simulated, so nobody is contacted. The notes, without the name on file, are sent to Google Gemini.
      </p>

      <div aria-live="polite">
        {steps.length > 0 && <ol className="mt-4 space-y-2 text-sm">{steps.map((step, index) => <Step key={index} step={step} />)}</ol>}
        {busy && <p className="mt-3 text-sm text-ink-muted">Working…</p>}
        {done && (
          <div className="mt-4 rounded-lg border border-green-300 bg-green-50 p-4 text-sm text-green-900">
            <p className="font-semibold">{done.message}</p>
            {done.follow_up && (
              <>
                <p className="mt-2 font-semibold">{done.follow_up.delivery}</p>
                <p className="mt-1 whitespace-pre-line">{done.follow_up.text}</p>
              </>
            )}
          </div>
        )}
      </div>
      {draft && <Draft key={draft.id} draft={draft} onDone={(result) => { setState({ steps, done: result }); onChange(); }} />}
      {error && <Alert tone="error" className="mt-4">{error}</Alert>}
    </Card>
  );
};

export default FollowUpPanel;
