import { useContext } from "react";
import { Link } from "react-router-dom";

import Badge from "../../components/Badge.jsx";
import LoadState from "../../components/LoadState.jsx";
import Navbar from "../../components/Navbar.jsx";
import { getDoctorPatients } from "../../api/index.js";
import { AppContext } from "../../context/AppContext.jsx";
import useLoad from "../../hooks/useLoad.js";

const PatientList = () => {
  const { data, error, loading, reload } = useLoad(getDoctorPatients);
  const { selectedDoctor } = useContext(AppContext);
  const patients = data?.patients ?? [];

  return (
    <div className="space-y-8">
      <Navbar title="My Patients" subtitle={selectedDoctor?.name ?? "Today's Schedule"} />

      <LoadState
        loading={loading}
        error={error}
        onRetry={reload}
        hasData={!!data}
        empty={!!data && patients.length === 0}
        emptyText="No patients yet. They appear here once they book with you."
      >
      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Age</th>
              <th className="px-4 py-3 font-medium">Appointment Time</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => {
              return (
                <tr key={patient.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-medium text-slate-900">{patient.name}</td>
                  <td className="px-4 py-3 text-slate-600">{patient.age}</td>
                  <td className="px-4 py-3 text-slate-600">{patient.summary?.next_appointment ?? "--"}</td>
                  <td className="px-4 py-3">
                    <Badge label={patient.visit_history > 0 ? "Active" : "New"} tone={patient.visit_history > 0 ? "consultation" : "waiting"} />
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      to={`/doctor/patients/${patient.id}`}
                      aria-label={`Open record: ${patient.name}`}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      Open record
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </LoadState>
    </div>
  );
};

export default PatientList;
