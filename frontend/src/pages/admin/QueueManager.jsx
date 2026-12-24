import { useState } from "react";

import { errorMessage, getAdminQueue, markQueueEntryDone } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import QueueTable from "../../components/QueueTable.jsx";
import { Alert, Card } from "../../components/ui.jsx";
import useLoad from "../../hooks/useLoad.js";

const QueueManager = () => {
  const { data, error, loading, reload } = useLoad(getAdminQueue);
  const [busyId, setBusyId] = useState(null);
  const [result, setResult] = useState(null); // { tone, text }

  const handleMarkDone = async (row) => {
    setBusyId(row.id);
    try {
      await markQueueEntryDone(row.id);
      await reload();
      setResult({ tone: "success", text: `${row.name} (${row.token}) is marked as done.` });
    } catch (err) {
      setResult({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  const queue = data?.queue ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Queue" subtitle={data && `${queue.length} ${queue.length === 1 ? "person" : "people"} waiting`} />
      {result && <Alert key={result.text} tone={result.tone} focus>{result.text}</Alert>}
      <Card className="!py-2">
        <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && queue.length === 0} emptyText="Nobody is waiting.">
          <QueueTable rows={queue} onMarkDone={handleMarkDone} busyId={busyId} />
        </LoadState>
      </Card>
    </div>
  );
};

export default QueueManager;
