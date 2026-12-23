import { useContext, useEffect, useState } from "react";

import PatientFields, { emptyPatient } from "../../components/PatientFields.jsx";
import Navbar from "../../components/Navbar.jsx";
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
    <div className="space-y-8">
      <Navbar title="Create Account" subtitle="Admin-only account creation" />

      {isDemoSession && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Creating accounts is turned off in the demo. The forms are shown so you can see how they work.
        </p>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {message}
        </div>
      )}

      <div className="rounded-2xl bg-white border border-slate-200 p-6">
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setActiveTab("patient")}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              activeTab === "patient"
                ? "bg-blue-600 text-white"
                : "border border-slate-200 text-slate-600"
            }`}
          >
            Create Patient
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("doctor")}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              activeTab === "doctor"
                ? "bg-blue-600 text-white"
                : "border border-slate-200 text-slate-600"
            }`}
          >
            Create Doctor
          </button>
        </div>

        <fieldset disabled={isDemoSession} className="min-w-0 disabled:opacity-60">
        {activeTab === "patient" ? (
          <form onSubmit={submitPatient} className="mt-6 grid gap-4 md:grid-cols-2">
            <PatientFields
              form={patientForm}
              onChange={handlePatientChange}
              labelClass="text-sm font-semibold text-slate-600"
              inputClass="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={loading}
                className="rounded-full bg-blue-600 px-6 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {loading ? "Saving..." : "Create patient"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={submitDoctor} className="mt-6 grid gap-4 md:grid-cols-2">
            <label className="text-sm font-semibold text-slate-600">
              Full name
              <input
                name="name"
                value={doctorForm.name}
                onChange={handleDoctorChange}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                required
              />
            </label>
            <label className="text-sm font-semibold text-slate-600">
              Username
              <input
                name="username"
                value={doctorForm.username}
                onChange={handleDoctorChange}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                minLength={3}
                autoCapitalize="none"
                required
              />
            </label>
            <label className="text-sm font-semibold text-slate-600">
              Password (8 or more characters)
              <input
                name="password"
                value={doctorForm.password}
                onChange={handleDoctorChange}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                type="password"
                minLength={8}
                autoComplete="new-password"
                required
              />
            </label>
            <label className="text-sm font-semibold text-slate-600">
              Department
              <select
                name="department_id"
                value={doctorForm.department_id}
                onChange={handleDoctorChange}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                required
              >
                <option value="">Select department</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-600">
              Specialization
              <input
                name="specialization"
                value={doctorForm.specialization}
                onChange={handleDoctorChange}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm font-semibold text-slate-600 flex items-center gap-2">
              <input
                type="checkbox"
                name="is_available"
                checked={doctorForm.is_available}
                onChange={handleDoctorChange}
              />
              Available for appointments
            </label>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={loading}
                className="rounded-full bg-blue-600 px-6 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {loading ? "Saving..." : "Create doctor"}
              </button>
            </div>
          </form>
        )}
        </fieldset>
      </div>
    </div>
  );
};

export default CreateAccount;
