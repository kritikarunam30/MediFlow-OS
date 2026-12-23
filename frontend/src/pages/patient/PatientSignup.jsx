import { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";

import { errorMessage, signupPatient } from "../../api/index.js";
import PatientFields, { emptyPatient } from "../../components/PatientFields.jsx";
import PublicPage from "../../components/PublicPage.jsx";
import { AppContext } from "../../context/AppContext.jsx";

const PatientSignup = () => {
  const navigate = useNavigate();
  const { demo, signIn } = useContext(AppContext);
  const [form, setForm] = useState(emptyPatient);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleChange = ({ target }) => setForm((prev) => ({ ...prev, [target.name]: target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data } = await signupPatient(form);
      signIn(data);
      navigate("/patient", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <PublicPage backTo="/patient/login" backLabel="Back to patient login">
      <div className="glass-panel max-w-4xl w-full p-6 sm:p-8 rounded-xl">
        <p className="font-data-label text-data-label text-primary-container uppercase tracking-wider">Patient Signup</p>
        <h1 className="font-headline-lg text-headline-lg text-primary mt-4">Create your patient profile</h1>
        <p className="text-on-surface-variant mt-4 leading-relaxed">
          This is a demonstration project. Please enter made-up details, not real medical information.
          {demo.data?.enabled && " New profiles are erased when the demo data is rebuilt."}
        </p>

        <form onSubmit={handleSubmit} className="mt-8 grid gap-4 md:grid-cols-2">
          <PatientFields
            form={form}
            onChange={handleChange}
            labelClass="text-sm font-semibold text-on-surface-variant"
            inputClass="mt-2 w-full rounded-xl border border-outline-variant bg-surface-container-low text-on-surface py-3 px-4 text-sm"
          />
          {error && (
            <p role="alert" className="md:col-span-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-primary-container text-on-primary-fixed px-6 py-3 text-sm font-bold disabled:opacity-50"
            >
              {loading ? "Creating…" : "Create profile"}
            </button>
          </div>
        </form>
      </div>
    </PublicPage>
  );
};

export default PatientSignup;
