import usePage from "../hooks/usePage.js";

/** The heading of a workspace page. `tab` is the name of the browser tab, when it differs. */
const PageHeader = ({ title, tab = title, subtitle, children }) => {
  const heading = usePage(tab);
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 ref={heading} tabIndex={-1} className="break-words text-2xl font-semibold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-ink-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
};

export default PageHeader;
