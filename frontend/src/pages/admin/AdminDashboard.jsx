import { getAdminStats } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import StatCard from "../../components/StatCard.jsx";
import useLoad from "../../hooks/useLoad.js";

const AdminDashboard = () => {
  const { data, error, loading, reload } = useLoad(getAdminStats);

  return (
    <div className="space-y-6">
      <PageHeader title="Admin Dashboard" subtitle="What needs attention now." />
      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard label="Waiting in the queue" value={data?.patients_waiting} to="/admin/queue" linkText="Open the queue" />
          <StatCard label="Departments on alert" value={data?.departments_on_alert} to="/admin/live-map" linkText="See departments" />
          <StatCard label="Average wait" value={`${data?.avg_wait_time_min} min`} />
          <StatCard label="Patients in departments" value={data?.total_patients_today} />
        </div>
      </LoadState>
    </div>
  );
};

export default AdminDashboard;
