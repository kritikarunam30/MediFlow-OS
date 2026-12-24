import { useContext, useEffect, useState } from "react";

import PatientFields, { emptyPatient } from "../../components/PatientFields.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Alert, Button, Card, Choice, Field, fieldClass } from "../../components/ui.jsx";
import { AppContext } from "../../context/AppContext.jsx";
import { createAdminDoctor, createAdminPatient, errorMessage, getAdminDepartments } from "../../api/index.js";

const emptyDoctor = {
  name: "",
  username: "",
  password: "",
  department_id: "",
  specialization: "",
  is_available: true,
};

/** The button, with what happened right above it instead of at the top of a long form. */
const Submit = ({ loading, error, message, children }) => (
  <div className="space-y-4 md:col-span-2">
    {error && <Alert tone="error">{error}</Alert>}
    {message && <Alert tone="success">{message}</Alert>}
    <Button type="submit" disabled={loading} className="w-full sm:w-auto">{loading ? "Saving…" : children}</Button>
  </div>
);

const CreateAccount = () => {
  const { isDemoSession } = useContext(AppContext);
  const [activeTab, setActiveTab] = useState("patient");
  const [departments, setDepartments] = useState([]);
  const [patientForm, setPatientForm] = useState(emptyPatient);
  const [doctorForm, setDoctorForm] = useState(emptyDoctor);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getAdminDepartments()
      .then((response) => {
        setDepartments(response.data.departments ?? []);
      })
      .catch((err) => {
        setError(`Departments could not be loaded. ${errorMessage(err)}`);
      });
  }, []);

  const handlePatientChange = (event) => {
    const { name, value } = event.target;
    setPatientForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleDoctorChange = (event) => {
    const { name, value, type, checked } = event.target;
    setDoctorForm((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const submitPatient = async (event) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const response = await createAdminPatient(patientForm);
      setMessage(`${response.data.message}. Username: ${response.data.username}`);
      setPatientForm(emptyPatient);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const submitDoctor = async (event) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const payload = {
        ...doctorForm,
        department_id: Number(doctorForm.department_id),
      };
      const response = await createAdminDoctor(payload);
      setMessage(`${response.data.message}. Username: ${response.data.username}`);
      setDoctorForm(emptyDoctor);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Create Account" subtitle="Only Administration can add patients and doctors." />

      {isDemoSession && (
        <Alert tone="warning">Creating accounts is turned off in the demo. The forms are shown so you can see how they work.</Alert>
      )}

      <Card>
        <Choice label="Type of account" value={activeTab} onChange={setActiveTab}
          options={[{ id: "patient", label: "Patient" }, { id: "doctor", label: "Doctor" }]} />

        <fieldset disabled={isDemoSession} className="mt-6 min-w-0">
          {activeTab === "patient" ? (
            <form onSubmit={submitPatient} className="grid gap-4 md:grid-cols-2">
              <PatientFields form={patientForm} onChange={handlePatientChange} />
              <Submit loading={loading} error={error} message={message}>Create patient</Submit>
            </form>
          ) : (
            <form onSubmit={submitDoctor} className="grid gap-4 md:grid-cols-2">
              <p className="text-sm text-ink-muted md:col-span-2">Fields marked * are needed.</p>
              <Field label="Full name *">
                <input name="name" value={doctorForm.name} onChange={handleDoctorChange} className={fieldClass} required />
              </Field>
              <Field label="Username *">
                <input name="username" value={doctorForm.username} onChange={handleDoctorChange} className={fieldClass}
                  minLength={3} autoComplete="off" autoCapitalize="none" required />
              </Field>
              <Field label="Password (8 or more characters) *">
                <input name="password" type="password" value={doctorForm.password} onChange={handleDoctorChange} className={fieldClass}
                  minLength={8} autoComplete="new-password" required />
              </Field>
              <Field label="Department *">
                <select name="department_id" value={doctorForm.department_id} onChange={handleDoctorChange} className={fieldClass} required>
                  <option value="">Choose a department</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>{dept.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Specialization">
                <input name="specialization" value={doctorForm.specialization} onChange={handleDoctorChange} className={fieldClass} />
              </Field>
              <label className="flex min-h-11 items-center gap-3 self-end text-sm font-semibold">
                <input type="checkbox" name="is_available" checked={doctorForm.is_available} onChange={handleDoctorChange} className="h-5 w-5 accent-brand" />
                Available for appointments
              </label>
              <Submit loading={loading} error={error} message={message}>Create doctor</Submit>
            </form>
          )}
        </fieldset>
      </Card>
    </div>
  );
};

export default CreateAccount;
