import { Badge, Button } from "./ui.jsx";

/** People waiting, in the order the server sends. Stacks on phones, so the button stays in reach. */
const QueueTable = ({ rows, onMarkDone, busyId }) => (
  <ul className="divide-y divide-line">
    {rows.map((row) => (
      <li key={row.id} className="flex items-center justify-between gap-4 py-3">
        <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-[5rem_1fr_1fr_auto] sm:items-center">
          <p className="font-semibold tabular-nums text-ink-muted">{row.token}</p>
          <p className="font-semibold">{row.name}</p>
          <p className="text-sm text-ink-muted">{row.department}, {row.wait_time_min} min wait</p>
          {row.status !== "Waiting" && <Badge>{row.status}</Badge>}
        </div>
        <Button variant="secondary" disabled={busyId !== null} onClick={() => onMarkDone(row)} aria-describedby={`queue-${row.id}`}>
          {busyId === row.id ? "Saving…" : "Mark Done"}
        </Button>
        <span id={`queue-${row.id}`} className="sr-only">{row.name}</span>
      </li>
    ))}
  </ul>
);

export default QueueTable;
