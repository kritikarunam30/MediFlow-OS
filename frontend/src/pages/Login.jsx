import { useContext, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { errorMessage, login } from "../api/index.js";
import EntryPage, { entryTitle } from "../components/EntryPage.jsx";
import { Alert, Button, Field, fieldClass, linkClass } from "../components/ui.jsx";
import { AppContext } from "../context/AppContext.jsx";
import usePage from "../hooks/usePage.js";
import useServer from "../hooks/useServer.js";

const LINES = [
  { label: "Patients", colour: "bg-route-patient text-white" },
  { label: "Doctors", colour: "bg-route-doctor text-white" },
  { label: "Administration", colour: "bg-route-admin text-navy" },
];

/** Three signs whose lines all run into the same form. */
const OneDoor = () => (
  <>
    <p className="mt-16 hidden max-w-md font-sign text-6xl font-extrabold leading-none tracking-tight lg:block">One door for the whole hospital</p>
    <ul className="-mr-5 mt-5 space-y-2 sm:-mr-10 lg:absolute lg:bottom-14 lg:left-10 lg:right-10 lg:mt-0 lg:space-y-6">
      {LINES.map(({ label, colour }, index) => (
        <li key={label} className="flex items-center" style={{ paddingLeft: `${index * 12}%` }}>
          <span className={`rounded-l-lg px-3 pb-1 pt-1.5 font-sign text-sm font-extrabold lg:px-5 lg:pb-2.5 lg:pt-3.5 lg:text-xl ${colour}`}>{label}</span>
          <span className={`line-in h-1.5 flex-1 lg:h-3 ${colour}`} style={{ animationDelay: `${index * 90}ms` }} />
        </li>
      ))}
    </ul>
  </>
);

const Login = () => {
  const navigate = useNavigate();
  const { activeRole, signIn } = useContext(AppContext);
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const heading = usePage("Sign in");
  const waking = useServer();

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
      signIn(data); // the account decides which workspace opens
      navigate(`/${data.role}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <EntryPage panel={<OneDoor />}>
      <h1 ref={heading} tabIndex={-1} className={entryTitle}>Sign in</h1>
      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <Field label="Username">
          <input name="username" value={form.username} onChange={handleChange} className={fieldClass}
            autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={120} required />
        </Field>
        <Field label="Password">
          <input type="password" name="password" value={form.password} onChange={handleChange} className={fieldClass}
            autoComplete="current-password" maxLength={128} required />
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" disabled={loading} className="w-full !min-h-12 text-base">{loading ? "Signing in…" : "Sign in"}</Button>
        {waking && <p role="status" className="text-sm text-ink-muted">The server is starting. This can take up to a minute.</p>}
      </form>
      <p className="mt-8 border-t border-line pt-6 text-sm">
        New patient? <Link to="/signup" className={linkClass}>Create a profile</Link>
      </p>
    </EntryPage>
  );
};

export default Login;
