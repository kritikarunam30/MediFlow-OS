import { getAdminLiveMap } from "../../api/index.js";
import Badge from "../../components/Badge.jsx";
import LoadState from "../../components/LoadState.jsx";
import Navbar from "../../components/Navbar.jsx";
import useLoad from "../../hooks/useLoad.js";

const LiveMap = () => {
  const { data, error, loading, reload } = useLoad(getAdminLiveMap);
  const departments = data?.departments ?? [];

  return (
    <div className="space-y-8">
      <Navbar title="Resource Monitoring" subtitle="Department Congestion" />
      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && !departments.length}>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {departments.map((dept) => (
            <div key={dept.id} className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900">{dept.name}</h3>
                <Badge label={dept.congestion} tone={dept.congestion.toLowerCase()} />
              </div>
              <p className="text-sm text-slate-500 mt-3">Current patients</p>
              <p className="text-3xl font-semibold text-slate-900 mt-1">{dept.patients}</p>
            </div>
          ))}
        </div>
      </LoadState>
    </div>
  );
};

export default LiveMap;
