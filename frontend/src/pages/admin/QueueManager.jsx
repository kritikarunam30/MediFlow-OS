import { useState } from "react";

import { errorMessage, getAdminQueue, markQueueEntryDone } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import Navbar from "../../components/Navbar.jsx";
import QueueTable from "../../components/QueueTable.jsx";
import useLoad from "../../hooks/useLoad.js";

const QueueManager = () => {
  const { data, error, loading, reload } = useLoad(getAdminQueue);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);

  const handleMarkDone = async (id) => {
    setBusyId(id);
    setActionError(null);
    try {
      await markQueueEntryDone(id);
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <Navbar title="Queue Manager" subtitle="Token Queue" />
      {actionError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{actionError}</p>
      )}
      <LoadState
        loading={loading}
        error={error}
        onRetry={reload}
        hasData={!!data}
        empty={data?.queue.length === 0}
        emptyText="Nobody is waiting."
      >
        <QueueTable rows={data?.queue ?? []} onMarkDone={handleMarkDone} busyId={busyId} />
      </LoadState>
    </div>
  );
};

export default QueueManager;
