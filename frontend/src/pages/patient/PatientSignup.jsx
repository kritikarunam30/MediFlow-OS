import { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";

import { errorMessage, signupPatient } from "../../api/index.js";
import PatientFields, { emptyPatient } from "../../components/PatientFields.jsx";
import PublicPage from "../../components/PublicPage.jsx";
import { Alert, Button } from "../../components/ui.jsx";
import { AppContext } from "../../context/AppContext.jsx";
import usePage from "../../hooks/usePage.js";

const PatientSignup = () => {
  const navigate = useNavigate();
  const { demo, signIn } = useContext(AppContext);
  const [form, setForm] = useState(emptyPatient);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const heading = usePage("Create a patient profile");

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
    <PublicPage wide backTo="/patient/login" backLabel="Back to patient sign in">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold sm:text-3xl">Create your patient profile</h1>
      <p className="mt-2 text-ink-muted">
        This is a demonstration project. Please enter made-up details, not real medical information.
        {demo.data?.enabled && " New profiles are erased when the demo data is rebuilt."}
      </p>

      <form onSubmit={handleSubmit} className="mt-6 grid gap-4 md:grid-cols-2">
        <PatientFields form={form} onChange={handleChange} />
        {error && <Alert tone="error" className="md:col-span-2">{error}</Alert>}
        <div className="md:col-span-2">
          <Button type="submit" disabled={loading} className="w-full sm:w-auto">{loading ? "Creating…" : "Create profile"}</Button>
        </div>
      </form>
    </PublicPage>
  );
};

export default PatientSignup;
