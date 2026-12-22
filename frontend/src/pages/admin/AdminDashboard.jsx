import { AlertTriangle, ListOrdered, Timer, Users } from "lucide-react";

import { getAdminStats } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import Navbar from "../../components/Navbar.jsx";
import StatCard from "../../components/StatCard.jsx";
import useLoad from "../../hooks/useLoad.js";

const AdminDashboard = () => {
  const { data, error, loading, reload } = useLoad(getAdminStats);

  return (
    <div className="space-y-8">
      <Navbar title="Admin Dashboard" subtitle="Operational Overview" />
      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard label="Patients in departments" value={data?.total_patients_today} icon={Users} />
          <StatCard label="Avg wait time" value={`${data?.avg_wait_time_min} min`} icon={Timer} accent="text-amber-600" />
          <StatCard label="Waiting in queue" value={data?.patients_waiting} icon={ListOrdered} accent="text-green-600" />
          <StatCard label="Departments on alert" value={data?.departments_on_alert} icon={AlertTriangle} accent="text-red-600" />
        </div>
      </LoadState>
    </div>
  );
};

export default AdminDashboard;
