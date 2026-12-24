import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

/** One number. With `to`, the whole card opens the page behind it. */
const StatCard = ({ label, value, to, linkText }) => (
  <div className="group relative rounded-xl border border-line bg-white p-4 sm:p-5">
    <p className="text-sm text-ink-muted">{label}</p>
    <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{value}</p>
    {to && (
      <Link to={to} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand after:absolute after:inset-0 group-hover:underline">
        {linkText}
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    )}
  </div>
);

export default StatCard;
