import { Link } from "react-router-dom";

import answer from "../assets/home/answer.webp";
import forecast from "../assets/home/forecast.webp";
import phoneBook from "../assets/home/phone-book.webp";
import phoneVisits from "../assets/home/phone-visits.webp";
import queue from "../assets/home/queue.webp";
import record from "../assets/home/record.webp";
import scribe from "../assets/home/scribe.webp";
import BuiltBy from "../components/BuiltBy.jsx";
import Logo from "../components/Logo.jsx";
import usePage from "../hooks/usePage.js";
import useServer from "../hooks/useServer.js";
import "./home.css";

const REPOSITORY = "https://github.com/kritikarunam30/MediFlow-OS";
const TITLE = "One system for the whole hospital visit";
const SHOT = "block h-auto rounded-xl border border-navy/20 bg-white shadow-[0_24px_48px_-24px_rgb(0_21_37/0.45)]";
const DISPLAY = "font-sign font-extrabold tracking-[-0.035em] text-balance";
const SOLID = "inline-flex min-h-12 items-center justify-center rounded-lg px-6 font-semibold transition-colors";

const SignIn = ({ className = "bg-navy text-white hover:bg-navy-line" }) => <Link to="/login" className={`${SOLID} ${className}`}>Sign in</Link>;

const Actions = ({ className = "" }) => (
  <div className={`flex flex-wrap items-center gap-x-6 gap-y-3 ${className}`}>
    <SignIn />
    <Link to="/signup" className="py-2 font-semibold underline decoration-2 underline-offset-4 hover:decoration-route-patient">Create a patient profile</Link>
  </div>
);

/** One department: its line ends at the sign, and the lines of later departments pass by. */
const Department = ({ id, sign, colour, passing = [], title, text, points, children }) => (
  <section id={id} aria-labelledby={`${id}-title`} className="relative pb-16 lg:pb-28">
    {passing.map((line) => <span key={line} aria-hidden="true" data-line={line} className="run" />)}
    <span aria-hidden="true" data-line={id} className="exit" />
    <div className="grid gap-10 pl-[calc(var(--edge)+var(--turn))] pr-[var(--edge)] pt-[37px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:pt-[62px]">
      <div>
        <p className={`inline-block rounded-r-lg px-4 pb-1.5 pt-2.5 font-sign text-lg font-extrabold leading-none lg:px-6 lg:pb-3.5 lg:pt-[1.15rem] lg:text-2xl lg:leading-none ${colour}`}>{sign}</p>
        <h2 id={`${id}-title`} className={`mt-7 text-[2rem] leading-[1.05] lg:mt-10 lg:text-5xl lg:leading-[1.02] ${DISPLAY}`}>{title}</h2>
        <p className="mt-4 max-w-prose text-ink-muted lg:mt-5 lg:text-lg">{text}</p>
        <ul className="mt-6 divide-y divide-navy/15 border-y border-navy/15 font-medium">
          {points.map((point) => <li key={point} className="py-3">{point}</li>)}
        </ul>
      </div>
      {children}
    </div>
  </section>
);

const NOTE = "Visit note, 3 Dec 2026";
const STATEMENTS = [
  { text: "Systolic BP: 148 mmHg on 25 Sep, then 138 mmHg on 3 Dec", from: "Test results, 25 Sep and 3 Dec 2026" },
  { text: "Home readings have come down since the last visit", from: NOTE },
  { text: "Occasional ankle swelling in the evenings", from: NOTE },
];
const SOURCES = [
  { label: "Test result, 25 Sep 2026", text: "Systolic BP 148 mmHg" },
  { label: "Test result, 3 Dec 2026", text: "Systolic BP 138 mmHg" },
  { label: NOTE, text: "“Home readings have come down since the last visit. Occasional ankle swelling in the evenings.”" },
];
// From the middle of a statement to the middle of its source, in rows of 100.
const LINKS = ["M0 50H100", "M0 50C55 50 45 150 100 150", "M0 150C55 150 45 250 100 250", "M0 250H100"];

/** A real answer of the assistant, with each statement tied to the record it came from. */
const Proof = () => (
  <figure className="mt-12 lg:mt-20">
    <p className="font-sign text-xl font-extrabold text-brand-bright lg:text-2xl">What changed since the last visit?</p>
    <div className="proof mt-5 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(5rem,2fr)_minmax(0,5fr)]">
      <ul className="lg:grid lg:auto-rows-fr">
        {STATEMENTS.map(({ text, from }) => (
          <li key={text} className="border-t border-navy-line py-5 lg:flex lg:items-center lg:py-4">
            <p className="text-lg font-medium text-white lg:pr-8 lg:text-2xl lg:leading-snug">
              {text}
              <span className="mt-1 block text-sm font-normal text-brand-bright lg:sr-only"> From: {from}</span>
            </p>
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="relative hidden lg:block">
        <svg viewBox="0 0 100 300" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {LINKS.map((d) => <path key={d} d={d} fill="none" stroke="#5df8d8" strokeWidth="3" vectorEffect="non-scaling-stroke" />)}
        </svg>
      </div>
      <ul aria-label="Sources" className="hidden auto-rows-fr lg:grid">
        {SOURCES.map(({ label, text }) => (
          <li key={label} className="flex items-center py-2">
            <div className="w-full rounded-lg bg-white px-6 py-5 text-ink">
              <p className="text-sm font-semibold text-brand">{label}</p>
              <p className="mt-1">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
    <figcaption className="mt-6 text-sm">A real answer from MediFlow Assistant about a fictional patient.</figcaption>
  </figure>
);

const Home = () => {
  const heading = usePage(TITLE);
  useServer(); // starts a sleeping server while the visitor reads

  return (
    <div className="lines overflow-x-clip bg-floor text-navy">
      <header className="flex items-center justify-between gap-6 px-[var(--edge)] py-4 lg:py-6">
        <Logo className="lg:!text-2xl" />
        <nav aria-label="Main" className="flex items-center gap-8 font-medium">
          <a href="#patient" className="hidden hover:underline lg:inline">Patients</a>
          <a href="#doctor" className="hidden hover:underline lg:inline">Doctors</a>
          <a href="#admin" className="hidden hover:underline lg:inline">Administration</a>
          <a href="#ai" className="hidden hover:underline lg:inline">How the AI is checked</a>
          <SignIn className="!min-h-11 bg-navy !px-5 text-white hover:bg-navy-line" />
        </nav>
      </header>

      <main id="content" tabIndex={-1}>
        <div className="relative pb-40 lg:pb-11">
          {["admin", "doctor", "patient"].map((line) => <span key={line} aria-hidden="true" data-line={line} className="bend" />)}
          <div className="grid gap-10 px-[var(--edge)] pt-6 lg:grid-cols-[minmax(0,1fr)_min(48vw,46rem)] lg:gap-12 lg:pt-10">
            <div className="lg:pb-28">
              <h1 ref={heading} tabIndex={-1} className={`text-[clamp(2.75rem,6.1vw,6rem)] leading-[0.98] ${DISPLAY}`}>{TITLE}</h1>
              <p className="mt-6 max-w-xl text-lg text-ink-muted lg:mt-8 lg:text-xl">
                Patients book their own visits, doctors ask the record a question, and administration sees who is
                waiting and how busy next week will be.
              </p>
              <Actions className="mt-8" />
            </div>
            {/* The lines come out from under this picture, so it has to reach below them. */}
            <picture className="relative z-10 lg:self-end">
              <source media="(max-width: 639px)" srcSet={answer} width="720" height="727" />
              <img src={record} width="1400" height="1311" alt="A doctor asks what changed since the last visit, and the answer links to the test results and the note it came from"
                className={`${SHOT} w-full`} />
            </picture>
          </div>
        </div>

        <Department id="patient" sign="Patients" colour="bg-route-patient text-white" passing={["admin", "doctor"]}
          title="Book a visit without a phone call"
          text="Choose a doctor, see the free times and pick one. The database itself refuses a second booking for the same time."
          points={["Move or cancel a visit", "See current medicines and prescriptions", "Print a health report"]}>
          <div className="flex justify-center gap-4 lg:justify-end lg:gap-8">
            <img src={phoneVisits} width="600" height="1200" loading="lazy" alt="A patient's phone with today's visit and the medicines they take" className={`${SHOT} w-[47%] max-w-[17rem] self-start !rounded-[1.4rem]`} />
            <img src={phoneBook} width="600" height="1200" loading="lazy" alt="Choosing a doctor, a date and a free time on a phone" className={`${SHOT} mt-10 w-[47%] max-w-[17rem] self-start !rounded-[1.4rem] lg:mt-20`} />
          </div>
        </Department>

        <Department id="doctor" sign="Doctors" colour="bg-route-doctor text-white" passing={["admin"]}
          title="Look at the patient, not the keyboard"
          text="Record or type the consultation. The scribe drafts the notes and lists the medicines, and nothing is saved until the doctor has corrected and approved it."
          points={["Start the day with today’s visits", "Ask a question about a patient’s record", "Get a warning when a medicine clashes with an allergy", "Prepare the follow-up visit"]}>
          <img src={scribe} width="1240" height="1806" loading="lazy" alt="Notes drafted by AI, with a reminder to check them and a warning that the patient is allergic to the medicine" className={`${SHOT} w-full self-start`} />
        </Department>

        <Department id="admin" sign="Administration" colour="bg-route-admin text-navy"
          title="See the busy days before they arrive"
          text="A forecast shows how many patients to expect over the next 7, 14 or 30 days, next to the queue as it is now."
          points={["Check people in and see how long they wait", "Approve new patients and create accounts", "Chat between departments"]}>
          <figure className="space-y-5">
            <img src={forecast} width="1300" height="818" loading="lazy" alt="A chart of the patients expected each day, with the level that counts as a surge" className={`${SHOT} w-full`} />
            <img src={queue} width="1300" height="520" loading="lazy" alt="Three people waiting, with their department and waiting time" className={`${SHOT} w-full`} />
            <figcaption className="text-sm text-ink-muted">The forecast learns from generated patient counts, not from a real hospital.</figcaption>
          </figure>
        </Department>

        <section id="ai" aria-labelledby="ai-title" className="on-navy bg-navy px-[var(--edge)] py-20 text-navy-text lg:py-32">
          <div className="lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-16">
            <h2 id="ai-title" className={`text-[2.6rem] leading-none text-white lg:text-7xl ${DISPLAY}`}>Every answer shows where it came from</h2>
            <p className="mt-6 max-w-prose lg:mt-0 lg:text-lg">
              The assistant reads one patient’s record and nothing else. A statement without a source, or with a number
              its source does not contain, is removed before the doctor sees it. If the record has no answer, it says so.
            </p>
          </div>
          <Proof />
          <p className="mt-12 max-w-prose border-t border-navy-line pt-6 lg:mt-16">
            In the project’s own test it passed 33 of 33 questions about fictional patients.{" "}
            <a href={`${REPOSITORY}/blob/main/docs/EVALUATION.md`} className="font-semibold text-white underline underline-offset-4 hover:text-brand-bright">Read every question and answer</a>
          </p>
        </section>

        <section aria-labelledby="end-title" className="flex flex-wrap items-end justify-between gap-8 px-[var(--edge)] py-20 lg:py-28">
          <h2 id="end-title" className={`max-w-[11em] text-[2.6rem] leading-none lg:text-7xl ${DISPLAY}`}>Three workspaces, one sign-in</h2>
          <Actions />
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3 border-t border-navy/15 px-[var(--edge)] py-7 text-sm text-ink-muted">
        <p>MediFlow OS is a portfolio project. Every person and record in it is fictional.</p>
        <BuiltBy />
        <a href={REPOSITORY} className="underline underline-offset-4 hover:text-navy">Source code on GitHub</a>
      </footer>
    </div>
  );
};

export default Home;
