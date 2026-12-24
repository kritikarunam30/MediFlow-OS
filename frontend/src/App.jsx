import { lazy, Suspense, useContext, useState } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import {
  CalendarCheck,
  ClipboardList,
  FileText,
  LayoutGrid,
  LineChart,
  Map,
  MessagesSquare,
  Pill,
  ShieldAlert,
  Stethoscope,
  UserPlus,
  Users,
} from "lucide-react";

import AppShell from "./components/AppShell.jsx";
import DemoBar from "./components/DemoBar.jsx";
import Home from "./pages/Home.jsx";
import AdminDashboard from "./pages/admin/AdminDashboard.jsx";
import CreateAccount from "./pages/admin/CreateAccount.jsx";
import MedicineInventory from "./pages/admin/MedicineInventory.jsx";
import QueueManager from "./pages/admin/QueueManager.jsx";
import LiveMap from "./pages/admin/LiveMap.jsx";
import DeptChat from "./pages/admin/DeptChat.jsx";
import EmergencyControl from "./pages/admin/EmergencyControl.jsx";
import DoctorDashboard from "./pages/doctor/DoctorDashboard.jsx";
import PatientList from "./pages/doctor/PatientList.jsx";
import PatientRecord from "./pages/doctor/PatientRecord.jsx";
import AIScribe from "./pages/doctor/AIScribe.jsx";
import PatientDashboard from "./pages/patient/PatientDashboard.jsx";
import BookAppointment from "./pages/patient/BookAppointment.jsx";
import HealthReport from "./pages/patient/HealthReport.jsx";
import Login from "./pages/Login.jsx";
import PatientSignup from "./pages/patient/PatientSignup.jsx";
import { AppContext } from "./context/AppContext.jsx";

// The chart library is large, so only visitors to this page download it.
const SurgePrediction = lazy(() => import("./pages/admin/SurgePrediction.jsx"));

const RoleLayout = ({ items, role }) => {
  const { activeRole, signOut } = useContext(AppContext);
  const [signInAs, setSignInAs] = useState(role);

  if (activeRole !== role) {
    return <Navigate to={activeRole ? `/${activeRole}` : `/${signInAs}/login`} replace />;
  }

  // Leaving is one step: signing out first and moving on afterwards would land on this role's sign-in.
  const switchRole = (next) => {
    setSignInAs(next);
    signOut();
  };

  return (
    <AppShell items={items} role={role} onSwitch={switchRole}>
      <Suspense fallback={<p role="status" className="text-sm text-ink-muted">Loading…</p>}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
};

const DepartmentRoute = ({ department, children }) => {
  const { selectedAdmin } = useContext(AppContext);
  return selectedAdmin?.department === department ? children : <Navigate to="/admin" replace />;
};

const doctorItems = [
  { to: "/doctor", label: "Dashboard", icon: LayoutGrid, end: true },
  { to: "/doctor/patients", label: "My Patients", icon: Users },
  { to: "/doctor/ai-scribe", label: "AI Scribe", icon: Stethoscope },
];

const patientItems = [
  { to: "/patient", label: "Dashboard", icon: LayoutGrid, end: true },
  { to: "/patient/book", label: "Book a Visit", icon: CalendarCheck },
  { to: "/patient/health-report", label: "My Health Report", icon: FileText },
];

const App = () => {
  const { demo, selectedAdmin } = useContext(AppContext);
  const [resets, setResets] = useState(0);
  const canCreateAccounts = selectedAdmin?.department === "Administration";

  const adminItems = [
    { to: "/admin", label: "Dashboard", icon: LayoutGrid, end: true },
    { to: "/admin/queue", label: "Queue", icon: ClipboardList },
    { to: "/admin/surge", label: "Surge Forecast", icon: LineChart },
    { to: "/admin/live-map", label: "Resource Monitoring", icon: Map },
    { to: "/admin/dept-chat", label: "Department Chat", icon: MessagesSquare },
    { to: "/admin/emergency", label: "Emergency", icon: ShieldAlert },
  ];

  if (canCreateAccounts) {
    adminItems.splice(1, 0, {
      to: "/admin/create-account",
      label: "Create Account",
      icon: UserPlus,
    });
  }

  if (selectedAdmin?.department === "Pharmacy") {
    adminItems.splice(2, 0, {
      to: "/admin/medicine-inventory",
      label: "Medicine Inventory",
      icon: Pill,
    });
  }

  return (
    // The height of the demo label, so that full-height pages can leave room for it.
    <div style={{ "--demo-bar": demo.data?.enabled === false ? "0rem" : "2rem" }}>
    <a href="#content" className="sr-only z-50 rounded-lg bg-white px-4 py-3 font-semibold text-brand focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
      Skip to content
    </a>
    <DemoBar onReset={() => setResets((count) => count + 1)} />
    {/* A new key reopens the current screen, so it loads the rebuilt data. */}
    <Routes key={resets}>
      <Route path="/" element={<Home />} />

      <Route path="/admin/login" element={<Login key="admin" role="admin" />} />
      <Route path="/doctor/login" element={<Login key="doctor" role="doctor" />} />
      <Route path="/patient/login" element={<Login key="patient" role="patient" />} />
      <Route path="/patient/signup" element={<PatientSignup />} />

      <Route
        path="/admin"
        element={<RoleLayout items={adminItems} role="admin" />}
      >
        <Route index element={<AdminDashboard />} />
        <Route
          path="create-account"
          element={
            <DepartmentRoute department="Administration">
              <CreateAccount />
            </DepartmentRoute>
          }
        />
        <Route path="medicine-inventory" element={<DepartmentRoute department="Pharmacy"><MedicineInventory /></DepartmentRoute>} />
        <Route path="queue" element={<QueueManager />} />
        <Route path="surge" element={<SurgePrediction />} />
        <Route path="live-map" element={<LiveMap />} />
        <Route path="dept-chat" element={<DeptChat />} />
        <Route path="emergency" element={<EmergencyControl />} />
      </Route>

      <Route
        path="/doctor"
        element={<RoleLayout items={doctorItems} role="doctor" />}
      >
        <Route index element={<DoctorDashboard />} />
        <Route path="patients" element={<PatientList />} />
        <Route path="patients/:patientId" element={<PatientRecord />} />
        <Route path="ai-scribe" element={<AIScribe />} />
      </Route>

      <Route
        path="/patient"
        element={<RoleLayout items={patientItems} role="patient" />}
      >
        <Route index element={<PatientDashboard />} />
        <Route path="book" element={<BookAppointment />} />
        <Route path="health-report" element={<HealthReport />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </div>
  );
};

export default App;
