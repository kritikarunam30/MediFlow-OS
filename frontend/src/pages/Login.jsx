import { useContext, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { errorMessage, login } from "../api/index.js";
import DemoLogin from "../components/DemoLogin.jsx";
import PublicPage from "../components/PublicPage.jsx";
import { Alert, Button, Field, fieldClass, linkClass } from "../components/ui.jsx";
import { AppContext } from "../context/AppContext.jsx";
import usePage from "../hooks/usePage.js";

const COPY = {
  admin: { title: "Admin sign in", text: "Queue, forecast, department chat and accounts." },
  doctor: { title: "Doctor sign in", text: "Your appointments, patients and the AI Scribe." },
  patient: { title: "Patient sign in", text: "Your appointments, prescriptions and health report." },
};

const Login = ({ role }) => {
  const navigate = useNavigate();
  const { activeRole, signIn } = useContext(AppContext);
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const copy = COPY[role];
  const heading = usePage(copy.title);

  if (activeRole) {
    return <Navigate to={`/${activeRole}`} replace />;
  }

  const handleChange = (event) => setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data } = await login(form.username, form.password);
      // The account decides the role, whichever sign-in page was used.
      signIn(data);
      navigate(`/${data.role}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <PublicPage backTo="/" backLabel="Back to start">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold sm:text-3xl">{copy.title}</h1>
      <p className="mt-1 text-ink-muted">{copy.text}</p>

      <DemoLogin role={role} className="mt-6 border-b border-line pb-6" />

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <Field label="Username">
          <input name="username" value={form.username} onChange={handleChange} className={fieldClass}
            autoComplete="username" autoCapitalize="none" maxLength={120} required />
        </Field>
        <Field label="Password">
          <input type="password" name="password" value={form.password} onChange={handleChange} className={fieldClass}
            autoComplete="current-password" maxLength={128} required />
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" disabled={loading} className="w-full">{loading ? "Signing in…" : "Sign in"}</Button>
      </form>

      {role === "patient" && (
        <p className="mt-6 text-sm">
          New here? <Link to="/patient/signup" className={linkClass}>Create a patient profile</Link>
        </p>
      )}
    </PublicPage>
  );
};

export default Login;
