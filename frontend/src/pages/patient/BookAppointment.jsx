import { useState } from "react";
import { Link } from "react-router-dom";

import { errorMessage, getPatientAvailableDoctors, postPatientBookAppointment } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import SlotPicker from "../../components/SlotPicker.jsx";
import { Alert, Button, buttonClass, Card, Field, fieldClass } from "../../components/ui.jsx";
import { showClock, showDay } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const EMPTY = { doctor: "", date: "", slot: "", complaint: "" };

const BookAppointment = () => {
  const { data, error: loadError, loading, reload } = useLoad(getPatientAvailableDoctors);
  const doctors = data ?? [];
  const [form, setForm] = useState(EMPTY);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [booked, setBooked] = useState(null);

  const change = (fields) => {
    setForm((prev) => ({ ...prev, ...fields }));
    setError(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await postPatientBookAppointment({
        doctor_id: Number(form.doctor),
        appointment_date: form.date,
        appointment_time: form.slot,
        complaint: form.complaint || null,
      });
      setBooked(response.data.appointment);
      setForm(EMPTY);
    } catch (err) {
      setError(errorMessage(err));
      setForm((prev) => ({ ...prev, slot: "" })); // the time may have been taken
      setAttempt((count) => count + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Book a Visit" />

      {booked ? (
        <Alert tone="success" focus className="!p-6">
          <h2 className="text-lg font-semibold">Your visit is booked</h2>
          <p className="mt-2 text-base">
            {showDay(booked.date)} at {showClock(booked.time)} with {booked.doctor_name}, {booked.department}.
          </p>
          {booked.complaint && <p className="mt-1">Reason: {booked.complaint}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <Link to="/patient" className={buttonClass()}>See my visits</Link>
            <Button variant="secondary" onClick={() => setBooked(null)}>Book another</Button>
          </div>
        </Alert>
      ) : (
        <LoadState loading={loading} error={loadError} onRetry={reload} hasData={!!data}
          empty={!!data && doctors.length === 0} emptyText="No doctors are taking appointments right now.">
          <Card>
            <form onSubmit={handleSubmit} className="space-y-5">
              <Field label="Doctor" className="max-w-xl">
                <select value={form.doctor} required className={fieldClass} onChange={(event) => change({ doctor: event.target.value, slot: "" })}>
                  <option value="">Choose a doctor</option>
                  {doctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.name}, {[...new Set([doctor.specialization, doctor.department])].filter(Boolean).join(", ")}
                    </option>
                  ))}
                </select>
              </Field>
              <SlotPicker doctorId={form.doctor} date={form.date} slot={form.slot} onChange={change} attempt={attempt} />
              <Field label="Reason for the visit (optional)" className="max-w-xl">
                <textarea rows="3" value={form.complaint} onChange={(event) => change({ complaint: event.target.value })} className={fieldClass} />
              </Field>
              {error && <Alert tone="error">{error}</Alert>}
              <Button type="submit" disabled={busy} className="w-full sm:w-auto">{busy ? "Booking…" : "Book visit"}</Button>
            </form>
          </Card>
        </LoadState>
      )}
    </div>
  );
};

export default BookAppointment;
