import { useMemo, useState } from "react";

import { getMedicineInventory } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import SampleNotice from "../../components/SampleNotice.jsx";
import useLoad from "../../hooks/useLoad.js";
import Navbar from "../../components/Navbar.jsx";

const MedicineInventory = () => {
  const [search, setSearch] = useState("");

  const { data, error, loading, reload } = useLoad(getMedicineInventory);

  const filteredInventory = useMemo(() => {
    const inventory = data?.inventory ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return inventory;
    return inventory.filter((item) => item.name.toLowerCase().includes(term));
  }, [data, search]);

  return (
    <div className="space-y-8">
      <Navbar title="Medicine Inventory" subtitle="Pharmacy overview" />

      <SampleNotice>A fixed sample list. Stock levels are not connected to a real pharmacy.</SampleNotice>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-md">
          <input
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"
            placeholder="Search medicines"
            aria-label="Search medicines"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
      <div className="rounded-2xl bg-white border border-slate-200 p-6">
        <div className="grid grid-cols-1 gap-4">
          {filteredInventory.map((item) => (
            <div key={item.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500 mt-1">{item.category}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                  {item.status}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-500 sm:grid-cols-4">
                <div>
                  <p className="font-semibold text-slate-600">Stock</p>
                  <p>{item.stock} {item.unit}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-600">Reorder level</p>
                  <p>{item.reorder_level} {item.unit}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-600">Expiry</p>
                  <p>{item.expiry_date}</p>
                </div>
              </div>
            </div>
          ))}
          {filteredInventory.length === 0 && (
            <p className="text-sm text-slate-500">No medicines match your search.</p>
          )}
        </div>
      </div>
      </LoadState>
    </div>
  );
};

export default MedicineInventory;
