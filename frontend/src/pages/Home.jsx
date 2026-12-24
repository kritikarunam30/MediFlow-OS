import { useContext } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import DemoLogin from "../components/DemoLogin.jsx";
import PublicPage from "../components/PublicPage.jsx";
import { AppContext } from "../context/AppContext.jsx";
import usePage from "../hooks/usePage.js";

const ROLES = [
  { to: "/doctor/login", label: "Doctor", text: "Appointments, patient records and AI-drafted notes" },
  { to: "/patient/login", label: "Patient", text: "Book, move or cancel visits and read your health report" },
  { to: "/admin/login", label: "Admin", text: "Waiting queue, departments, forecast and accounts" },
];

const Home = () => {
  const heading = usePage("");
  const { demo } = useContext(AppContext);
  const demoOff = demo.data?.enabled === false;

  return (
    <PublicPage
      wide
      intro={
        <div className="mb-8">
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold text-white sm:text-4xl">Hospital workflows in one place</h1>
          <p className="mt-4 max-w-2xl text-lg">
            One app for hospital admins, doctors and patients. A demonstration project that uses fictional data only
            and is not for real medical use.
          </p>
        </div>
      }
    >
      <DemoLogin className="mb-8 border-b border-line pb-8" />
      <section aria-labelledby="sign-in-title">
        <h2 id="sign-in-title" className="text-lg font-semibold">{demoOff ? "Sign in" : "Sign in with a password"}</h2>
        <ul className="mt-2 divide-y divide-line">
          {ROLES.map(({ to, label, text }) => (
            <li key={to}>
              <Link to={to} className="group flex items-center justify-between gap-4 rounded-lg py-3 hover:bg-brand-soft sm:px-3">
                <span>
                  <span className="block font-semibold text-brand group-hover:underline">{label}</span>
                  <span className="block text-sm text-ink-muted">{text}</span>
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-brand" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </PublicPage>
  );
};

export default Home;
