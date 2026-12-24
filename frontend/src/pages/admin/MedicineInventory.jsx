import { useMemo, useState } from "react";

import { getMedicineInventory } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import SampleNotice from "../../components/SampleNotice.jsx";
import { Badge, Card, Field, fieldClass } from "../../components/ui.jsx";
import { showDates } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const MedicineInventory = () => {
  const [search, setSearch] = useState("");
  const { data, error, loading, reload } = useLoad(getMedicineInventory);

  const items = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.inventory ?? []).filter((item) => item.name.toLowerCase().includes(term));
  }, [data, search]);

  return (
    <div className="space-y-6">
      <PageHeader title="Medicine Inventory" />
      <SampleNotice>A fixed sample list. Stock levels are not connected to a real pharmacy.</SampleNotice>
      <Card>
        <Field label="Search medicines" className="max-w-md">
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className={fieldClass} />
        </Field>
        <div className="mt-4">
          <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && items.length === 0} emptyText="No medicines match your search.">
            <ul className="divide-y divide-line">
              {items.map((item) => (
                <li key={item.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 md:grid-cols-[2fr_2fr_2fr_auto]">
                  <p>
                    <span className="font-semibold">{item.name}</span>
                    <span className="block text-sm text-ink-muted">{item.category}</span>
                  </p>
                  <p className="col-span-2 row-start-2 text-sm md:col-span-1 md:row-start-auto">
                    <span className="font-semibold">{item.stock} {item.unit}</span>
                    <span className="block text-ink-muted">Reorder at {item.reorder_level}</span>
                  </p>
                  <p className="col-span-2 row-start-3 text-sm text-ink-muted md:col-span-1 md:row-start-auto">Expires {showDates(item.expiry_date)}</p>
                  <p><Badge tone={item.status === "In stock" ? "success" : "warning"}>{item.status}</Badge></p>
                </li>
              ))}
            </ul>
          </LoadState>
        </div>
      </Card>
    </div>
  );
};

export default MedicineInventory;
