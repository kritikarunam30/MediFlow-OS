import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { getAdminEmergencyAlerts } from "../api/index.js";
import DashboardSwitcher from "./DashboardSwitcher.jsx";

const Sidebar = ({ items, currentRole, onRoleChange }) => {
  const [criticalCount, setCriticalCount] = useState(0);

  useEffect(() => {
    // Only the admin sidebar shows alerts
    if (currentRole !== "admin") return undefined;

    const countCriticalAlerts = async () => {
      try {
        const { data } = await getAdminEmergencyAlerts();
        setCriticalCount(data.alerts.filter((alert) => alert.level === "critical").length);
      } catch {
        setCriticalCount(0); // The badge is a hint; the Emergency page reports errors itself
      }
    };
    countCriticalAlerts();
    const interval = setInterval(countCriticalAlerts, 30000);
    return () => clearInterval(interval);
  }, [currentRole]);

  return (
    <aside className="glass-panel sm:w-64 w-16 shrink-0 min-h-screen flex flex-col print:hidden border-r border-outline-variant/30">
      <div className="px-4 py-6 border-b border-outline-variant/30 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center font-bold">
            M
          </div>
          <div className="hidden sm:block">
            <p className="font-data-label text-xs uppercase tracking-wider text-primary-container">
              MediFlow-OS
            </p>
          </div>
        </div>
        {currentRole && onRoleChange && (
          <DashboardSwitcher currentRole={currentRole} onRoleChange={onRoleChange} />
        )}
      </div>
      
      <nav className="flex-1 px-2 py-6 space-y-2">
        {items.map((item) => {
          const Icon = item.icon;
          const isEmergency = item.label === "Emergency";
          const showBadge = isEmergency && criticalCount > 0;

          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                [
                  "flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-300 relative",
                  isActive
                    ? "bg-primary-container/20 text-primary border border-primary-container/40 shadow-glow-cyan"
                    : "text-on-surface-variant hover:bg-surface-container-high hover:text-primary hover:border hover:border-primary-container/20",
                ].join(" ")
              }
              end={item.end}
              aria-label={item.label}
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {showBadge && (
                  <div className="absolute -top-1 -right-1 h-4 w-4 bg-error rounded-full flex items-center justify-center animate-pulse">
                    <span className="text-on-error text-[10px] font-bold">
                      {criticalCount}
                    </span>
                  </div>
                )}
              </div>
              <span className="hidden sm:inline text-sm font-medium">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
};

export default Sidebar;
