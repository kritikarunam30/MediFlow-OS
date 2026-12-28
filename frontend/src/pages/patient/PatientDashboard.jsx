import { useState } from "react";
import { Link } from "react-router-dom";

import {
  cancelPatientAppointment,
  errorMessage,
  getPatientDashboard,
  reschedulePatientAppointment,
} from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import SlotPicker from "../../components/SlotPicker.jsx";
import { Alert, Badge, Button, buttonClass, Card, ConfirmButton, Empty, linkClass } from "../../components/ui.jsx";
import { showClock, showDates, showDay } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const MoveVisit = ({ visit, onMoved, onClose }) => {
  const [choice, setChoice] = useState({ date: "", slot: "" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await reschedulePatientAppointment(visit.id, { appointment_date: choice.date, appointment_time: choice.slot });
      onMoved(`Your visit with ${visit.doctor} is now ${showDay(choice.date)} at ${showClock(choice.slot)}.`);
    } catch (err) {
      setError(errorMessage(err));
      setChoice((prev) => ({ ...prev, slot: "" })); // the time may have been taken
      setAttempt((count) => count + 1);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} aria-label={`New time with ${visit.doctor}`} className="mt-4 space-y-5 rounded-lg border border-line bg-slate-50 p-4">
      <SlotPicker doctorId={visit.doctor_id} date={choice.date} slot={choice.slot} onChange={setChoice} attempt={attempt} />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Move visit"}</Button>
        <Button variant="secondary" onClick={onClose}>Keep the old time</Button>
      </div>
    </form>
  );
};

const PatientDashboard = () => {
  const { data, error, loading, reload } = useLoad(getPatientDashboard);
  const [result, setResult] = useState(null); // { tone, text, count }: a new count moves the focus again
  const [moving, setMoving] = useState(null);

  const finish = (tone, text) => {
    setMoving(null);
    setResult((prev) => ({ tone, text, count: (prev?.count ?? 0) + 1 }));
    reload();
  };

  const cancel = async (visit) => {
    try {
      await cancelPatientAppointment(visit.id);
      finish("success", `Your visit with ${visit.doctor} on ${showDates(visit.date)} is cancelled.`);
    } catch (err) {
      finish("error", errorMessage(err));
    }
  };

  const upcoming = data?.upcoming_appointments ?? [];
  const past = data?.past_appointments ?? [];
  const medicines = data?.current_medications ?? [];
  const prescriptions = data?.recent_prescriptions ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title={data ? `Hello, ${data.patient.name}` : "Your visits"} tab="Dashboard"
        subtitle={data?.linked_doctor && `Your doctor is ${data.linked_doctor.name}, ${data.linked_doctor.department}.`}>
        <Link to="/patient/book" className={buttonClass()}>Book a visit</Link>
      </PageHeader>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
        {result && <Alert key={result.count} tone={result.tone} focus>{result.text}</Alert>}

        <Card title="Upcoming visits">
          {upcoming.length === 0 && <Empty>You have no visits booked.</Empty>}
          <ul className="divide-y divide-line">
            {upcoming.map((visit) => (
              <li key={visit.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-semibold">{showDay(visit.date)} at {showClock(visit.time)}</p>
                    <p>{visit.doctor}, {visit.department}</p>
                    {visit.complaint && <p className="text-sm text-ink-muted">Reason: {visit.complaint}</p>}
                  </div>
                  {moving !== visit.id && (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" onClick={() => setMoving(visit.id)}>Reschedule</Button>
                      <ConfirmButton
                        question={`Cancel your visit on ${showDates(visit.date)} at ${showClock(visit.time)}?`}
                        confirmLabel="Yes, cancel it"
                        keepLabel="Keep the visit"
                        onConfirm={() => cancel(visit)}
                      >
                        Cancel visit
                      </ConfirmButton>
                    </div>
                  )}
                </div>
                {moving === visit.id && <MoveVisit visit={visit} onMoved={(text) => finish("success", text)} onClose={() => setMoving(null)} />}
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Medicines you take now" action={<Link to="/patient/health-report" className={`text-sm ${linkClass}`}>Full health report</Link>}>
            {medicines.length === 0 && <Empty>None recorded.</Empty>}
            <ul className="divide-y divide-line">
              {medicines.map((item) => (
                <li key={item.name} className="py-2"><span className="font-semibold">{item.name}</span> {item.dosage}</li>
              ))}
            </ul>
          </Card>

          <Card title="Recent prescriptions">
            {prescriptions.length === 0 && <Empty>None recorded.</Empty>}
            <ul className="divide-y divide-line">
              {prescriptions.map((item) => (
                <li key={item.id} className="py-2">
                  {item.medications?.map((medicine) => [medicine.name, medicine.dosage].filter(Boolean).join(" ")).join(", ")}
                  <span className="block text-sm text-ink-muted">{showDates(item.date)}, {item.doctor}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card title="Past visits">
          {past.length === 0 && <Empty>No past visits.</Empty>}
          <ul className="divide-y divide-line">
            {past.map((visit) => (
              <li key={visit.id} className="flex items-start justify-between gap-3 py-2">
                <div>
                  <p>{showDates(visit.date)}{visit.complaint && `: ${visit.complaint}`}</p>
                  <p className="text-sm text-ink-muted">{visit.doctor}</p>
                </div>
                <Badge>{visit.status}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </LoadState>
    </div>
  );
};

export default PatientDashboard;
