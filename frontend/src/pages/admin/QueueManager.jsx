import { useEffect, useState } from "react";

import { checkInVisit, errorMessage, getAdminQueue, markQueueEntryDone } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Alert, Button, Card } from "../../components/ui.jsx";
import { showClock, showWait } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const REFRESH_MS = 30000;

/** One person per line. Stacks on phones, so the button stays in reach. */
const Line = ({ lead, name, detail, children }) => (
  <li className="flex items-center justify-between gap-4 py-3">
    <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-[5rem_1fr_1.4fr] sm:items-center">
      <p className="font-semibold tabular-nums text-ink-muted">{lead}</p>
      <p className="font-semibold">{name}</p>
      <p className="text-sm text-ink-muted">{detail}</p>
    </div>
    {children}
  </li>
);

const QueueManager = () => {
  const { data, error, loading, reload } = useLoad(getAdminQueue);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { tone, text }

  // Doctors finish visits and other desks check people in, so the list keeps itself up to date.
  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const act = async (request, done) => {
    setBusy(true);
    setResult(null);
    try {
      const response = await request();
      setResult({ tone: "success", text: done ?? `${response.data.message}.` });
    } catch (err) {
      setResult({ tone: "error", text: errorMessage(err) });
    }
    await reload(); // also after an error: somebody else may have been faster
    setBusy(false);
  };

  const queue = data?.queue ?? [];
  const arrivals = data?.arrivals ?? [];
  const state = { loading, error, onRetry: reload, hasData: !!data };

  return (
    <div className="space-y-6">
      <PageHeader title="Queue" subtitle="Check people in when they arrive. They leave the queue when the doctor completes the visit." />
      {result && <Alert key={result.text} tone={result.tone} focus>{result.text}</Alert>}

      <Card title={`Waiting now${data ? ` (${queue.length})` : ""}`}>
        <LoadState {...state} empty={!!data && queue.length === 0} emptyText="Nobody is waiting.">
          <ul className="divide-y divide-line">
            {queue.map((row) => (
              <Line key={row.id} lead={row.token} name={row.name} detail={`${row.department}, waiting ${showWait(row.wait_min)}`}>
                <Button variant="secondary" disabled={busy} aria-label={`Mark done: ${row.name}`}
                  onClick={() => act(() => markQueueEntryDone(row.id), `${row.name} (${row.token}) is marked as done.`)}>
                  Mark done
                </Button>
              </Line>
            ))}
          </ul>
        </LoadState>
      </Card>

      {data && (
        <Card title={`Expected today (${arrivals.length})`}>
          <LoadState {...state} empty={arrivals.length === 0} emptyText="Nobody else is expected today.">
            <ul className="divide-y divide-line">
              {arrivals.map((visit) => (
                <Line key={visit.appointment_id} lead={showClock(visit.time)} name={visit.name} detail={`${visit.doctor}, ${visit.department}`}>
                  <Button disabled={busy} aria-label={`Check in: ${visit.name}`} onClick={() => act(() => checkInVisit(visit.appointment_id))}>Check in</Button>
                </Line>
              ))}
            </ul>
          </LoadState>
        </Card>
      )}
    </div>
  );
};

export default QueueManager;
