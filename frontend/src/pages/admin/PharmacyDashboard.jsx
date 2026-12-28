import { getMedicineInventory } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import SampleNotice from "../../components/SampleNotice.jsx";
import StatCard from "../../components/StatCard.jsx";
import { Badge, Card } from "../../components/ui.jsx";
import useLoad from "../../hooks/useLoad.js";

/** What Pharmacy sees first. The queue, forecast and emergencies belong to the other departments. */
const PharmacyDashboard = () => {
  const { data, error, loading, reload } = useLoad(getMedicineInventory);
  const medicines = data?.inventory ?? [];
  const low = medicines.filter((medicine) => medicine.stock <= medicine.reorder_level);

  return (
    <div className="space-y-6">
      <PageHeader title="Pharmacy Dashboard" subtitle="Which medicines need attention now." />
      <SampleNotice>A fixed sample list. Stock levels are not connected to a real pharmacy.</SampleNotice>
      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <StatCard label="Medicines to reorder" value={low.length} />
            <StatCard label="Medicines on the list" value={medicines.length} to="/admin/medicine-inventory" linkText="Open the inventory" />
          </div>
          <Card title="To reorder">
            <LoadState hasData empty={low.length === 0} emptyText="Every medicine is above its reorder level.">
              <ul className="divide-y divide-line">
                {low.map((medicine) => (
                  <li key={medicine.id} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="font-semibold">{medicine.name}</p>
                      <p className="text-sm text-ink-muted">{medicine.stock} {medicine.unit} left, reorder at {medicine.reorder_level}</p>
                    </div>
                    <Badge tone="warning">{medicine.status}</Badge>
                  </li>
                ))}
              </ul>
            </LoadState>
          </Card>
        </div>
      </LoadState>
    </div>
  );
};

export default PharmacyDashboard;
