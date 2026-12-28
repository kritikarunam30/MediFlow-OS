/** Three lines, like the ones on a hospital floor that lead to each department. */
const Logo = ({ className = "" }) => (
  <span className={`inline-flex items-center gap-2.5 font-sign text-xl font-extrabold tracking-tight ${className}`}>
    <svg aria-hidden="true" viewBox="0 0 24 22" className="h-[0.95em] w-auto shrink-0">
      <path d="M0 3h21" stroke="#f2ab00" strokeWidth="5" />
      <path d="M0 11h16" stroke="#3f7bff" strokeWidth="5" />
      <path d="M0 19h11" stroke="#00a88a" strokeWidth="5" />
    </svg>
    <span className="translate-y-[0.06em]">MediFlow OS</span>
  </span>
);

export default Logo;
