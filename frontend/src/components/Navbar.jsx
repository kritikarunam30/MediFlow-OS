import { LogOut, UserCircle } from "lucide-react";
import { useContext } from "react";

import { AppContext } from "../context/AppContext.jsx";

const Navbar = ({ title, subtitle }) => {
  const { selectedDoctor, selectedPatient, selectedAdmin, signOut } = useContext(AppContext);
  const name = selectedDoctor?.name ?? selectedPatient?.name ?? selectedAdmin?.department;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm uppercase tracking-[0.2em] text-slate-500 break-words">{subtitle}</p>
        <h2 className="text-2xl font-semibold text-black">{title}</h2>
      </div>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5">
          <UserCircle className="h-5 w-5 text-slate-500" />
          <span className="text-sm text-slate-700">{name}</span>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );
};

export default Navbar;
