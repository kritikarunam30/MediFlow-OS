import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { errorMessage, signupPatient } from "../api/index.js";
import EntryPage, { entryTitle } from "../components/EntryPage.jsx";
import PatientFields, { emptyPatient } from "../components/PatientFields.jsx";
import { Alert, Button, buttonClass, linkClass } from "../components/ui.jsx";
import usePage from "../hooks/usePage.js";
import useServer from "../hooks/useServer.js";

const STOPS = [
  { title: "Fill in your profile", text: "Your details and the username you want." },
  { title: "Administration checks it", text: "Nobody can use a profile before a person approves it." },
  { title: "Sign in", text: "Book a visit and read your health report." },
];

// Done, now, later
const DOTS = ["border-route-patient bg-route-patient", "border-route-patient bg-white", "border-floor-line bg-floor"];

const Route = ({ current }) => (
  <ol className="mt-6 lg:mt-20">
    {STOPS.map(({ title, text }, index) => (
      <li key={title} aria-current={index === current ? "step" : undefined} className="relative pb-5 pl-9 last:pb-1 lg:pb-12 lg:pl-14">
        {index < STOPS.length - 1 && (
          <span className={`absolute left-[7px] top-3 h-full w-1.5 lg:left-[10px] lg:w-3 ${index < current ? "bg-route-patient" : "bg-floor-line"}`} />
        )}
        <span className={`absolute left-0 top-1 h-5 w-5 rounded-full border-4 lg:h-8 lg:w-8 lg:border-[6px] ${DOTS[Math.sign(index - current) + 1]}`} />
        <p className={`font-sign text-lg font-extrabold leading-tight lg:text-3xl ${index === current ? "" : "opacity-75"}`}>{title}</p>
        <p className="mt-1 hidden max-w-xs text-ink-muted lg:block">{text}</p>
      </li>
    ))}
  </ol>
);

const Waiting = () => {
  const heading = useRef(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className={entryTitle}>Your profile is waiting for approval</h1>
      <p className="mt-5 max-w-prose text-ink-muted">
        An administrator checks every new profile. Once it is approved, sign in with the username and password you chose.
      </p>
      <p className="mt-8"><Link to="/login" className={buttonClass()}>Go to sign in</Link></p>
    </>
  );
};

const Signup = () => {
  const [form, setForm] = useState(emptyPatient);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("open"); // open, sending, sent
  const heading = usePage("Create a patient profile");
  const waking = useServer();

  const handleChange = ({ target }) => setForm((prev) => ({ ...prev, [target.name]: target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setStatus("sending");
    try {
      await signupPatient(form);
      setStatus("sent");
    } catch (err) {
      setError(errorMessage(err));
      setStatus("open");
    }
  };

  return (
    <EntryPage panel={<Route current={status === "sent" ? 1 : 0} />}>
      {status === "sent" ? <Waiting /> : (
        <>
          <h1 ref={heading} tabIndex={-1} className={entryTitle}>Create a patient profile</h1>
          <p className="mt-4 text-ink-muted">This is a portfolio project, so please don’t enter real medical details.</p>
          <form onSubmit={handleSubmit} className="mt-8 grid gap-5 md:grid-cols-2">
            <PatientFields form={form} onChange={handleChange} />
            {error && <Alert tone="error" className="md:col-span-2">{error}</Alert>}
            <div className="md:col-span-2">
              <Button type="submit" disabled={status === "sending"} className="w-full !min-h-12 text-base">
                {status === "sending" ? "Sending…" : "Send for approval"}
              </Button>
              {waking && <p role="status" className="mt-3 text-sm text-ink-muted">The server is starting. This can take up to a minute.</p>}
            </div>
          </form>
          <p className="mt-8 border-t border-line pt-6 text-sm">
            Already approved? <Link to="/login" className={linkClass}>Sign in</Link>
          </p>
        </>
      )}
    </EntryPage>
  );
};

export default Signup;
