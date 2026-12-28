import { Link } from "react-router-dom";

import BuiltBy from "./BuiltBy.jsx";
import Logo from "./Logo.jsx";

/** Sign-in and sign-up: the page's form on white, beside a panel in the colour of the home page. */
const EntryPage = ({ panel, children }) => (
  <div className="flex min-h-screen flex-col bg-white lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
    <header className="relative overflow-hidden bg-floor px-5 py-5 text-navy sm:px-10 lg:py-8">
      <Link to="/" aria-label="MediFlow OS home" className="relative z-10 inline-block py-1"><Logo /></Link>
      {panel}
    </header>
    <div className="flex flex-1 flex-col">
      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-xl flex-1 px-5 py-10 sm:px-10 lg:flex lg:flex-col lg:justify-center">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-xl px-5 pb-6 text-sm text-ink-muted sm:px-10"><BuiltBy /></footer>
    </div>
  </div>
);

export const entryTitle = "font-sign text-4xl font-extrabold tracking-tight text-navy sm:text-5xl";

export default EntryPage;
