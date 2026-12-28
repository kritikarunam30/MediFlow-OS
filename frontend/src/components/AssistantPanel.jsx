import { useState } from "react";

import { askAboutPatient, errorMessage } from "../api/index.js";
import { showDates } from "../dates.js";
import { Alert, Button, Card, fieldClass, linkClass } from "./ui.jsx";

const SUGGESTIONS = ["What changed since the last visit?", "Which medicines is the patient taking now?", "Any allergies?"];

/** Ask about one patient. Every statement links to the record item it came from. */
const AssistantPanel = ({ patientId }) => {
  const [question, setQuestion] = useState("");
  const [state, setState] = useState({}); // { busy, asked, answer, error }

  const ask = async (text) => {
    const asked = text.trim();
    if (!asked || state.busy) {
      return;
    }
    setQuestion(asked);
    setState({ busy: true, asked });
    try {
      setState({ asked, answer: (await askAboutPatient(patientId, asked)).data });
    } catch (error) {
      setState({ asked, error: errorMessage(error) });
    }
  };

  const { answer } = state;

  return (
    <Card title="MediFlow Assistant" className="print:hidden">
      <p className="-mt-2 max-w-3xl text-sm text-ink-muted">
        Finds what this record says and links to the source. It does not diagnose or suggest treatment, and it can
        miss things, so open the source to check. Your question and parts of this record, without the name on file, are
        sent to Google Gemini.
      </p>

      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
      >
        <input
          aria-label="Question about this patient"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={500}
          placeholder="Ask about this patient's record"
          className={`${fieldClass} min-w-0 flex-1`}
        />
        <Button type="submit" disabled={state.busy || !question.trim()}>{state.busy ? "Searching…" : "Ask"}</Button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((text) => (
          <button
            key={text}
            type="button"
            disabled={state.busy}
            onClick={() => ask(text)}
            className="min-h-11 rounded-full border border-line-strong px-4 text-sm hover:bg-brand-soft disabled:bg-slate-100 disabled:text-ink-muted md:min-h-9"
          >
            {text}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {state.busy && <p className="mt-4 text-sm text-ink-muted">Reading the record…</p>}
        {answer && (
          <div className="mt-4 rounded-lg bg-slate-50 p-4">
            <p className="font-semibold">{state.asked}</p>
            {answer.message && <p className="mt-2">{answer.message}</p>}
            {answer.claims.length > 0 && (
              <ul className="mt-2 space-y-3">
                {answer.claims.map((claim, index) => (
                  <li key={index}>
                    <p>
                      {claim.noted_on.length > 0 && (
                        <span className="font-semibold">Note of {showDates(claim.noted_on.join(" and "))}: </span>
                      )}
                      {showDates(claim.text)}
                    </p>
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {claim.sources.map((source) => (
                        // A plain link, so the browser scrolls to the item and marks it as :target.
                        <a key={source.id} href={`#${source.id}`} className={linkClass}>
                          {source.label}
                        </a>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {answer.removed_claims > 0 && (
              <p className="mt-3 text-sm text-amber-800">
                Removed because the source did not support it: {answer.removed_claims}{" "}
                {answer.removed_claims === 1 ? "statement" : "statements"}.
              </p>
            )}
            {answer.incomplete && (
              <p className="mt-3 text-sm text-amber-800">Some notes could not be searched, so this may be incomplete.</p>
            )}
          </div>
        )}
      </div>
      {state.error && <Alert tone="error" className="mt-4">{state.error}</Alert>}
    </Card>
  );
};

export default AssistantPanel;
