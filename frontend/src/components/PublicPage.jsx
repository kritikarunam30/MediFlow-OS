import { Link } from "react-router-dom";

/** Header and centred content shared by the sign-in and sign-up pages. */
const PublicPage = ({ backTo = "/", backLabel = "Back to Home", children }) => (
  <div className="min-h-screen flex flex-col overflow-x-hidden font-body-md text-body-md bg-background">
    <header className="sticky top-0 z-50 flex justify-between items-center gap-4 w-full px-6 md:px-margin-desktop py-4 bg-surface-bright border-b border-white/5">
      <div className="font-display-lg text-[24px] font-bold text-primary tracking-tighter">MediFlow OS</div>
      <Link to={backTo} className="text-on-surface-variant hover:text-surface-tint transition-colors text-sm">
        ← {backLabel}
      </Link>
    </header>
    <main className="flex-grow flex items-center justify-center px-4 sm:px-6 py-12">{children}</main>
  </div>
);

export default PublicPage;
