import { Link } from "react-router-dom";

/** Navy page with one white panel, shared by the start, sign-in and sign-up pages. */
const PublicPage = ({ backTo, backLabel, intro, wide = false, children }) => (
  <div className="on-navy flex min-h-[calc(100vh-var(--demo-bar))] flex-col bg-navy text-navy-text">
    <header className="flex items-center justify-between gap-4 px-4 py-4 sm:px-8">
      <p className="font-display text-xl font-bold text-white">MediFlow OS</p>
      {backTo && <Link to={backTo} className="py-2 text-sm underline underline-offset-2 hover:text-white">{backLabel}</Link>}
    </header>
    <main id="content" tabIndex={-1} className={`mx-auto w-full flex-1 px-4 pb-12 pt-4 sm:px-8 sm:pt-10 ${wide ? "max-w-4xl" : "max-w-lg"}`}>
      {intro}
      <div className="on-white rounded-xl bg-white p-5 text-ink sm:p-8">{children}</div>
    </main>
  </div>
);

export default PublicPage;
