import { useCallback, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  errorMessage,
  getDoctorAppointmentsByStatus,
  getDoctorAppointmentsRange,
  getDoctorDashboard,
  updateDoctorAppointmentStatus,
} from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import MonthCalendar from "../../components/MonthCalendar.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Alert, Badge, Button, buttonClass, Card, Choice, Empty, linkClass } from "../../components/ui.jsx";
import { AppContext } from "../../context/AppContext.jsx";
import { dateKey, showClock, showDates, showDay, showWait } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const HISTORY_SHOWN = 10;

const Visit = ({ visit, when, children }) => (
  <li className="grid gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[11rem_1fr_auto]">
    <p className="font-semibold">{when}</p>
    <div className="min-w-0">
      <Link to={`/doctor/patients/${visit.patient_id}`} className={linkClass}>{visit.patient_name}</Link>
      {typeof visit.waiting_min === "number" && <> <Badge tone="warning">Checked in, waiting {showWait(visit.waiting_min)}</Badge></>}
      <p className="text-sm text-ink-muted">
        {[visit.patient_age && `Age ${visit.patient_age}`, visit.patient_phone, visit.complaint].filter(Boolean).join(" · ")}
      </p>
      {visit.notes && <p className="mt-1 text-sm">Notes: {visit.notes}</p>}
    </div>
    <div className="flex flex-wrap items-start gap-2">{children}</div>
  </li>
);

const VisitGroup = ({ title, visits, emptyText, children }) =>
  visits.length === 0 && !emptyText ? null : (
    <div className="mt-6 first:mt-0">
      <h3 className="mb-3 border-b border-line pb-2 text-sm font-semibold text-ink-muted">{title}</h3>
      {visits.length === 0 ? <Empty>{emptyText}</Empty> : <ul className="divide-y divide-line">{visits.map(children)}</ul>}
    </div>
  );

const Visits = ({ today, byStatus, onStatus, busyId }) => {
  const [view, setView] = useState("active");
  const active = byStatus.data?.active_appointments ?? [];
  const past = byStatus.data?.completed_appointments ?? [];
  const now = dateKey(new Date());

  const open = (visit) => (
    <Visit key={visit.id} visit={visit} when={visit.date === now ? showClock(visit.time) : `${showDay(visit.date)}, ${showClock(visit.time)}`}>
      {visit.date <= now && <Link to={`/doctor/ai-scribe?patient=${visit.patient_id}&visit=${visit.id}`} className={buttonClass("secondary")}>Write note</Link>}
      <Button variant={visit.date <= now ? "primary" : "secondary"} disabled={busyId === visit.id} onClick={() => onStatus(visit, "Completed")}
        aria-label={`Mark completed: ${visit.patient_name}, ${showDay(visit.date)}`}>
        Mark completed
      </Button>
    </Visit>
  );

  return (
    <Card
      title="Appointments"
      action={
        <Choice label="Which appointments" value={view} onChange={setView}
          options={[{ id: "active", label: `Open (${active.length})` }, { id: "past", label: `Past (${past.length})` }]} />
      }
    >
      <LoadState loading={byStatus.loading} error={byStatus.error} onRetry={byStatus.reload} hasData={!!byStatus.data}>
        {view === "active" ? (
          <>
            <VisitGroup title={today} visits={active.filter((visit) => visit.date === now)} emptyText="No open visits today.">{open}</VisitGroup>
            <VisitGroup title="Earlier, still open" visits={active.filter((visit) => visit.date < now)}>{open}</VisitGroup>
            <VisitGroup title="Coming up" visits={active.filter((visit) => visit.date > now)}>{open}</VisitGroup>
          </>
        ) : past.length === 0 ? (
          <Empty>No past appointments.</Empty>
        ) : (
          <>
            {past.length > HISTORY_SHOWN && <p className="mb-3 text-sm text-ink-muted">The latest {HISTORY_SHOWN} of {past.length}. Older visits are in each patient&apos;s record.</p>}
            <ul className="divide-y divide-line">
              {past.slice(0, HISTORY_SHOWN).map((visit) => (
                <Visit key={visit.id} visit={visit} when={`${showDay(visit.date)}, ${showClock(visit.time)}`}>
                  <span className="py-1.5"><Badge tone={visit.status === "Completed" ? "success" : "neutral"}>{visit.status}</Badge></span>
                  {visit.status !== "Cancelled" && (
                    <Button variant="secondary" disabled={busyId === visit.id} onClick={() => onStatus(visit, "Scheduled")}
                      aria-label={`Open again: ${visit.patient_name}, ${showDay(visit.date)}`}>
                      Open again
                    </Button>
                  )}
                </Visit>
              ))}
            </ul>
          </>
        )}
      </LoadState>
    </Card>
  );
};

const PatientSummary = ({ patient }) => {
  const next = patient.upcoming_appointment;
  const names = (medicines) => medicines?.map((medicine) => medicine.name).join(", ") || "None";
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <Link to={`/doctor/patients/${patient.id}`} className={linkClass}>{patient.name}</Link>
      <p className="text-sm text-ink-muted">Age {patient.age} · {patient.existing_conditions?.join(", ") || "No conditions recorded"}</p>
      <p className="text-sm">Next visit: {next ? `${showDay(next.date)}, ${showClock(next.time)}` : "none booked"}</p>
      <details className="mt-1 text-sm">
        <summary className="cursor-pointer py-1 text-brand">Quick look</summary>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {[["Allergies", patient.allergies ?? "None"], ["Medicines now", names(patient.current_medications)], ["Medicines before", names(patient.previous_medications)],
            ["Blood group", patient.blood_group ?? "Not recorded"], ["Phone", patient.phone ?? "Not recorded"], ["Visits", patient.visit_history]].map(([term, value]) => (
            <div key={term} className="contents"><dt className="text-ink-muted">{term}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <p className="mt-2 text-ink-muted">Latest note</p>
        <p className="whitespace-pre-line">{patient.latest_consultation?.soap_notes ?? "No notes yet."}</p>
      </details>
    </li>
  );
};

const DoctorDashboard = () => {
  const { selectedDoctor } = useContext(AppContext);
  const { data, error, loading, reload } = useLoad(getDoctorDashboard);
  const byStatus = useLoad(getDoctorAppointmentsByStatus);
  const [result, setResult] = useState(null); // { tone, text, undo }
  const [busyId, setBusyId] = useState(null);
  const [month, setMonth] = useState(() => new Date());
  const [calendar, setCalendar] = useState({ visits: [], loading: true, error: null });

  const loadCalendar = useCallback(async () => {
    setCalendar((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const [year, index] = [month.getFullYear(), month.getMonth()];
      const response = await getDoctorAppointmentsRange(dateKey(new Date(year, index, 1)), dateKey(new Date(year, index + 1, 0)));
      setCalendar({ visits: response.data.appointments, loading: false, error: null });
    } catch (err) {
      setCalendar({ visits: [], loading: false, error: errorMessage(err) });
    }
  }, [month]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  // Patients book, move and check in meanwhile, so coming back to this tab loads the visits again.
  const reloadVisits = byStatus.reload;
  useEffect(() => {
    const refresh = () => {
      loadCalendar();
      reloadVisits();
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [loadCalendar, reloadVisits]);

  const changeStatus = async (visit, status, undone = false) => {
    setBusyId(visit.id);
    try {
      await updateDoctorAppointmentStatus(visit.id, status);
      const text = `${visit.patient_name}'s visit is ${status === "Completed" ? "marked as completed" : "open again"}.`;
      setResult({ tone: "success", text, undo: undone ? null : () => changeStatus(visit, status === "Completed" ? "Scheduled" : "Completed", true) });
    } catch (err) {
      setResult({ tone: "error", text: errorMessage(err) });
    }
    await Promise.all([byStatus.reload(), reload(), loadCalendar()]);
    setBusyId(null);
  };

  const today = data
    ? `Today: ${data.appointments_today} ${data.appointments_today === 1 ? "visit" : "visits"}, ${data.completed} completed, ${data.pending} to go`
    : "Today";

  return (
    <div className="space-y-6">
      <PageHeader title="Doctor Dashboard" subtitle={[selectedDoctor?.name, selectedDoctor?.department].filter(Boolean).join(", ")} />

      {result && (
        <Alert key={result.text} tone={result.tone} focus className="flex flex-wrap items-center justify-between gap-3">
          {result.text}
          {result.undo && <button type="button" onClick={result.undo} disabled={busyId !== null} className="min-h-8 font-semibold underline underline-offset-2">Undo</button>}
        </Alert>
      )}

      <Visits today={today} byStatus={byStatus} onStatus={changeStatus} busyId={busyId} />

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr] xl:items-start">
        <div className="min-w-0 space-y-3">
          {calendar.error && <Alert tone="error">The calendar could not be loaded. {calendar.error}</Alert>}
          <MonthCalendar month={month} onMonth={setMonth} visits={calendar.visits} loading={calendar.loading} onRefresh={loadCalendar} />
        </div>
        <Card title="My patients">
          <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={data?.assigned_patients?.length === 0} emptyText="No patients yet.">
            <ul className="divide-y divide-line">{data?.assigned_patients?.map((patient) => <PatientSummary key={patient.id} patient={patient} />)}</ul>
          </LoadState>
        </Card>
      </div>

      {data && (
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <Card title="Recent notes">
            {!data.recent_consultations?.length && <Empty>None yet.</Empty>}
            <ul className="divide-y divide-line">
              {data.recent_consultations?.map((note) => (
                <li key={note.id} className="py-1">
                  <details>
                    <summary className="cursor-pointer py-1.5"><span className="font-semibold">{note.patient}</span>, {showDates(note.date)}</summary>
                    <p className="whitespace-pre-line pb-3 pl-4 text-sm">{note.soap_notes}</p>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Recent prescriptions">
            {!data.recent_prescriptions?.length && <Empty>None yet.</Empty>}
            <ul className="divide-y divide-line">
              {data.recent_prescriptions?.map((item) => (
                <li key={item.id} className="py-2">
                  <p><span className="font-semibold">{item.patient}</span>, {showDates(item.date)}</p>
                  <p className="text-sm">{item.medications?.map((medicine) => [medicine.medication, medicine.dosage].filter(Boolean).join(" ")).join(", ")}</p>
                  {item.notes && <p className="text-sm text-ink-muted">{item.notes}</p>}
                  {item.medications?.filter((medicine) => medicine.allergy_warning).map((medicine) => (
                    <p key={medicine.id} className="text-sm text-amber-800">{medicine.allergy_warning} Prescribed anyway: {medicine.allergy_reason}</p>
                  ))}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
};

export default DoctorDashboard;
