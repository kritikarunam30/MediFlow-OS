import { ChevronDown, LogOut, Menu, X } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";

import { getAdminEmergencyAlerts } from "../api/index.js";
import { AppContext } from "../context/AppContext.jsx";

const ROLES = { admin: "Admin", doctor: "Doctor", patient: "Patient" };
const ITEM = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition-colors";

const useCriticalAlerts = (role) => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    // Only the admin menu shows alerts
    if (role !== "admin") return undefined;
    const load = async () => {
      try {
        const { data } = await getAdminEmergencyAlerts();
        setCount(data.alerts.filter((alert) => alert.level === "critical").length);
      } catch {
        setCount(0); // The number is a hint; the Emergency page reports errors itself
      }
    };
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, [role]);
  return count;
};

/** Each role is a separate account, so switching means signing in again. */
const SwitchRole = ({ role, onSwitch }) => {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);

  const close = (event) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation(); // on a phone, leave the menu around it open
      setOpen(false);
      trigger.current.focus();
    }
  };

  return (
    <div onKeyDown={close}>
      <button ref={trigger} type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${ITEM} hover:bg-white/10`}>
        <ChevronDown aria-hidden="true" className={`h-5 w-5 ${open ? "rotate-180" : ""}`} />
        Switch role
      </button>
      {open && (
        <div className="ml-8 border-l border-navy-line pl-2">
          <p className="px-3 py-1 text-xs">You will be signed out.</p>
          {Object.entries(ROLES).filter(([id]) => id !== role).map(([id, label]) => (
            <button key={id} type="button" className={`${ITEM} hover:bg-white/10`} onClick={() => onSwitch(id)}>
              Sign in as {label.toLowerCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** Menu and content of a signed-in user: a side bar on wide screens, a menu button on phones. */
const AppShell = ({ items, role, onSwitch, children }) => {
  const { selectedDoctor, selectedPatient, selectedAdmin, signOut } = useContext(AppContext);
  const [open, setOpen] = useState(false);
  const menuButton = useRef(null);
  const critical = useCriticalAlerts(role);
  const name = selectedDoctor?.name ?? selectedPatient?.name ?? selectedAdmin?.department;

  const closeMenu = (event) => {
    if (event.key === "Escape" && open) {
      setOpen(false);
      menuButton.current.focus();
    }
  };

  return (
    <div className="min-h-[calc(100vh-var(--demo-bar))] md:flex">
      <aside
        aria-label="Workspace"
        onKeyDown={closeMenu}
        className="on-navy bg-navy text-navy-text print:hidden md:sticky md:top-[var(--demo-bar)] md:flex md:h-[calc(100vh-var(--demo-bar))] md:w-60 md:shrink-0 md:flex-col md:overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-2 md:py-5">
          <div>
            <p className="font-display text-lg font-bold text-white">MediFlow OS</p>
            <p className="text-xs">{ROLES[role]} workspace</p>
          </div>
          <button ref={menuButton} type="button" aria-expanded={open} aria-controls="workspace-menu" onClick={() => setOpen(!open)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-navy-line px-3 text-sm font-semibold text-white md:hidden">
            {open ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
            Menu
          </button>
        </div>

        <div id="workspace-menu" className={`${open ? "block" : "hidden"} px-2 pb-4 md:flex md:flex-1 md:flex-col`}>
          <nav aria-label="Pages">
            <ul className="space-y-1">
              {items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} onClick={() => setOpen(false)}
                    className={({ isActive }) => `${ITEM} ${isActive ? "bg-brand-bright text-navy" : "hover:bg-white/10 hover:text-white"}`}>
                    <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                    {label}
                    {label === "Emergency" && critical > 0 && (
                      <span className="ml-auto rounded-full bg-red-700 px-2 text-xs font-bold text-white">
                        {critical}<span className="sr-only"> critical</span>
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mt-4 border-t border-navy-line pt-4 md:mt-auto">
            <p className="break-words px-3 pb-2 text-sm font-semibold text-white">{name}</p>
            <button type="button" onClick={signOut} className={`${ITEM} hover:bg-white/10`}>
              <LogOut aria-hidden="true" className="h-5 w-5" />
              Sign out
            </button>
            <SwitchRole role={role} onSwitch={onSwitch} />
          </div>
        </div>
      </aside>

      <main id="content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
        {children}
      </main>
    </div>
  );
};

export default AppShell;
