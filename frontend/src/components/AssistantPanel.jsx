import { Sparkles } from "lucide-react";
import { useState } from "react";

import { askAboutPatient, errorMessage } from "../api/index.js";
import { showDates } from "../dates.js";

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
    <section aria-labelledby="assistant-title" className="rounded-2xl border border-cyan-200 bg-white p-4 sm:p-6 print:hidden">
      <h3 id="assistant-title" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Sparkles aria-hidden="true" className="h-5 w-5 text-cyan-700" />
        MediFlow Assistant
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        Finds what this record says and links to the source. It does not diagnose or suggest treatment, and it can
        miss things, so open the source to check. Your question and parts of this record, without the name on file, are
        sent to Google Gemini.
      </p>

      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row"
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
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900"
        />
        <button
          type="submit"
          disabled={state.busy || !question.trim()}
          className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {state.busy ? "Searching…" : "Ask"}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((text) => (
          <button
            key={text}
            type="button"
            disabled={state.busy}
            onClick={() => ask(text)}
            className="rounded-full border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {text}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {state.busy && <p className="mt-4 text-sm text-slate-500">Reading the record…</p>}
        {answer && (
          <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-800">
            <p className="font-semibold text-slate-900">{state.asked}</p>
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
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {claim.sources.map((source) => (
                        // A plain link, so the browser scrolls to the item and marks it as :target.
                        <a key={source.id} href={`#${source.id}`} className="font-semibold text-blue-700 underline underline-offset-2">
                          {source.label}
                        </a>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {answer.removed_claims > 0 && (
              <p className="mt-3 text-xs text-amber-800">
                Removed because the source did not support it: {answer.removed_claims}{" "}
                {answer.removed_claims === 1 ? "statement" : "statements"}.
              </p>
            )}
            {answer.incomplete && (
              <p className="mt-3 text-xs text-amber-800">Some notes could not be searched, so this may be incomplete.</p>
            )}
          </div>
        )}
      </div>
      {state.error && (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>
      )}
    </section>
  );
};

export default AssistantPanel;
