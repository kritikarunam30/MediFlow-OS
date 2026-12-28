import { useContext } from "react";
import { Link } from "react-router-dom";

import { getAdminStats } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import StatCard from "../../components/StatCard.jsx";
import { Alert } from "../../components/ui.jsx";
import { AppContext } from "../../context/AppContext.jsx";
import { showWait } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const AdminDashboard = () => {
  const { selectedAdmin } = useContext(AppContext);
  const { data, error, loading, reload } = useLoad(getAdminStats);
  const signups = selectedAdmin?.department === "Administration" ? data?.signups_waiting : 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Admin Dashboard" subtitle="What needs attention now." />
      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
        {signups > 0 && (
          <Alert tone="warning" className="mb-4">
            {signups === 1 ? "1 patient has signed up and is" : `${signups} patients have signed up and are`} waiting for approval.{" "}
            <Link to="/admin/approvals" className="font-semibold underline underline-offset-2">Open approvals</Link>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard label="Waiting in the queue" value={data?.patients_waiting} to="/admin/queue" linkText="Open the queue" />
          <StatCard label="Departments on alert" value={data?.departments_on_alert} to="/admin/live-map" linkText="See departments" />
          <StatCard label="Average wait so far" value={showWait(data?.avg_wait_time_min)} />
          <StatCard label="Visits today" value={data?.visits_today} />
        </div>
      </LoadState>
    </div>
  );
};

export default AdminDashboard;
