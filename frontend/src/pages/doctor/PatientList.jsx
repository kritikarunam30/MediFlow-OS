import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import { getDoctorPatients } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Badge, Card } from "../../components/ui.jsx";
import { showClock, showDay } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const PatientList = () => {
  const { data, error, loading, reload } = useLoad(getDoctorPatients);
  const patients = data?.patients ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="My patients" subtitle="Everyone who has an appointment with you, next visit first." />
      <Card className="!py-2">
        <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && patients.length === 0}
          emptyText="No patients yet. They appear here once they book with you.">
          <ul className="divide-y divide-line">
            {patients.map((patient) => {
              const next = patient.upcoming_appointment;
              return (
                // The link covers the whole row, so there is nothing small to aim for.
                <li key={patient.id} className="group relative flex items-center justify-between gap-4 py-4">
                  <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                    <div>
                      <Link to={`/doctor/patients/${patient.id}`} aria-label={`Open record: ${patient.name}`}
                        className="font-semibold text-brand after:absolute after:inset-0 group-hover:underline">
                        {patient.name}
                      </Link>
                      <p className="text-sm text-ink-muted">Age {patient.age} · {patient.visit_history ? `${patient.visit_history} ${patient.visit_history === 1 ? "visit" : "visits"}` : <Badge tone="warning">New patient</Badge>}</p>
                    </div>
                    <p className="text-sm sm:self-center">
                      <span className="text-ink-muted">Next visit: </span>
                      {next ? `${showDay(next.date)}, ${showClock(next.time)}` : "none booked"}
                    </p>
                  </div>
                  <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-brand" />
                </li>
              );
            })}
          </ul>
        </LoadState>
      </Card>
    </div>
  );
};

export default PatientList;
