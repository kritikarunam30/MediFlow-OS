import { useCallback, useEffect, useState } from "react";

import { getAccessLog } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Badge, Card, Choice, Field, fieldClass } from "../../components/ui.jsx";
import { dateKey, showClock, showDay } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const when = (at) => {
  const time = new Date(at);
  return `${showDay(dateKey(time))}, ${showClock(time.toTimeString().slice(0, 5))}`;
};

const AccessLog = () => {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("all");
  const request = useCallback(() => getAccessLog(search, show === "refused"), [search, show]);
  const { data, error, loading, reload } = useLoad(request);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const entries = data?.entries ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Access Log" subtitle="Which doctor used which patient's record, newest first. It shows no medical details." />
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Field label="Search by doctor or patient" className="w-full max-w-md">
            <input type="search" value={typed} maxLength={120} onChange={(event) => setTyped(event.target.value)} className={fieldClass} />
          </Field>
          <Choice label="Which entries" value={show} onChange={setShow} options={[{ id: "all", label: "All" }, { id: "refused", label: "Refused" }]} />
        </div>
        <div className="mt-4">
          <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && entries.length === 0}
            emptyText={search || show === "refused" ? "Nothing matches." : "No doctor has opened a record yet."}>
            <ul className="divide-y divide-line">
              {entries.map((entry) => (
                <li key={entry.id} className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[13rem_1fr_1.2fr] md:items-center">
                  <p className="text-sm tabular-nums text-ink-muted">{when(entry.at)}</p>
                  <p className="font-semibold">{entry.doctor}</p>
                  <p>
                    {entry.patient}
                    <span className="block text-sm text-ink-muted">{entry.allowed ? entry.action : <Badge tone="error">{entry.action}</Badge>}</span>
                  </p>
                </li>
              ))}
            </ul>
            {data?.more && <p className="mt-3 text-sm text-ink-muted">These are the latest {entries.length}. Search to find older ones.</p>}
          </LoadState>
        </div>
      </Card>
    </div>
  );
};

export default AccessLog;
