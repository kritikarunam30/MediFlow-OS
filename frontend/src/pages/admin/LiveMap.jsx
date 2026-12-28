import { getAdminLiveMap } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Badge, Card } from "../../components/ui.jsx";
import { showWait } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const LEVELS = ["High", "Moderate", "Low"];
const people = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const TONES = { High: "error", Moderate: "warning", Low: "success" };

const LiveMap = () => {
  const { data, error, loading, reload } = useLoad(getAdminLiveMap);
  const departments = [...(data?.departments ?? [])].sort(
    (a, b) => LEVELS.indexOf(a.load) - LEVELS.indexOf(b.load) || b.waiting - a.waiting || b.longest_wait_min - a.longest_wait_min
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Resource Monitoring" subtitle="How busy each department is now, busiest first." />
      <Card className="!py-2">
        <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && !departments.length}>
          <ul className="divide-y divide-line">
            {departments.map((dept) => (
              <li key={dept.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-3 sm:grid-cols-[1fr_1.6fr_8rem]">
                <p className="font-semibold">{dept.name}</p>
                <p className="row-start-2 text-sm text-ink-muted sm:row-start-auto">
                  {dept.waiting > 0 ? `${people(dept.waiting, "person", "people")} waiting, longest ${showWait(dept.longest_wait_min)}` : "Nobody waiting"},{" "}
                  {people(dept.visits_today, "visit", "visits")} today
                </p>
                <p className="row-span-2 sm:row-span-1"><Badge tone={TONES[dept.load]}>{dept.load} load</Badge></p>
              </li>
            ))}
          </ul>
        </LoadState>
      </Card>
      <p className="text-sm text-ink-muted">
        High means that somebody has waited 45 minutes or that 4 people are waiting for each doctor. Moderate means 20 minutes or 2 people.
      </p>
    </div>
  );
};

export default LiveMap;
