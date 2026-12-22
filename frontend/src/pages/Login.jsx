import { useContext, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { errorMessage, login } from "../api/index.js";
import DemoLogin from "../components/DemoLogin.jsx";
import PublicPage from "../components/PublicPage.jsx";
import { AppContext } from "../context/AppContext.jsx";

const COPY = {
  admin: { label: "Admin Access", title: "Admin / Reception", text: "Queues, forecasts, department chat and accounts." },
  doctor: { label: "Doctor Access", title: "Doctor", text: "Your patients, appointments and the AI Scribe." },
  patient: { label: "Patient Access", title: "Patient", text: "Your appointments, prescriptions and health report." },
};

const Login = ({ role }) => {
  const navigate = useNavigate();
  const { activeRole, signIn } = useContext(AppContext);
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const copy = COPY[role];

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

  const inputClass =
    "mt-2 w-full rounded-xl border border-outline-variant bg-surface-container-low px-4 py-3 text-on-surface outline-none focus:border-primary-container";

  return (
    <PublicPage>
      <div className="glass-panel w-full max-w-md p-6 sm:p-8 rounded-xl">
        <p className="font-data-label text-data-label text-primary-container uppercase tracking-wider">{copy.label}</p>
        <h1 className="font-headline-lg text-headline-lg text-primary mt-4">{copy.title} sign in</h1>
        <p className="text-on-surface-variant mt-3">{copy.text}</p>

        <DemoLogin role={role} className="mt-6 border-b border-outline-variant pb-6" />

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <label className="block text-sm text-on-surface-variant">
            Username
            <input
              name="username"
              value={form.username}
              onChange={handleChange}
              className={inputClass}
              autoComplete="username"
              autoCapitalize="none"
              maxLength={120}
              required
            />
          </label>
          <label className="block text-sm text-on-surface-variant">
            Password
            <input
              type="password"
              name="password"
              value={form.password}
              onChange={handleChange}
              className={inputClass}
              autoComplete="current-password"
              maxLength={128}
              required
            />
          </label>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-primary-container text-on-primary-fixed py-3.5 font-bold disabled:opacity-50"
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        {role === "patient" && (
          <Link
            to="/patient/signup"
            className="mt-4 block w-full rounded-xl border border-outline-variant py-3 text-center text-sm font-semibold text-on-surface-variant hover:border-primary-container/50"
          >
            Create a new profile
          </Link>
        )}
      </div>
    </PublicPage>
  );
};

export default Login;
