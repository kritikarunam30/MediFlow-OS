import { getAdminLiveMap } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Badge, Card } from "../../components/ui.jsx";
import useLoad from "../../hooks/useLoad.js";

const LEVELS = ["High", "Moderate", "Low"];
const TONES = { High: "error", Moderate: "warning", Low: "success" };

const LiveMap = () => {
  const { data, error, loading, reload } = useLoad(getAdminLiveMap);
  const departments = [...(data?.departments ?? [])].sort((a, b) => LEVELS.indexOf(a.congestion) - LEVELS.indexOf(b.congestion));

  return (
    <div className="space-y-6">
      <PageHeader title="Resource Monitoring" subtitle="How busy each department is, busiest first." />
      <Card className="!py-2">
        <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && !departments.length}>
          <ul className="divide-y divide-line">
            {departments.map((dept) => (
              <li key={dept.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-3 sm:grid-cols-[1fr_10rem_8rem]">
                <p className="font-semibold">{dept.name}</p>
                <p className="row-start-2 text-sm text-ink-muted sm:row-start-auto">{dept.patients} {dept.patients === 1 ? "patient" : "patients"}</p>
                <p className="row-span-2 sm:row-span-1"><Badge tone={TONES[dept.congestion]}>{dept.congestion} load</Badge></p>
              </li>
            ))}
          </ul>
        </LoadState>
      </Card>
    </div>
  );
};

export default LiveMap;
