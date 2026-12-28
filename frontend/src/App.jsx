import { lazy, Suspense, useContext } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import {
  CalendarCheck,
  ClipboardList,
  FileText,
  History,
  LayoutGrid,
  LineChart,
  Map,
  MessagesSquare,
  Pill,
  ShieldAlert,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

import AppShell from "./components/AppShell.jsx";
import Home from "./pages/Home.jsx";
import AccessLog from "./pages/admin/AccessLog.jsx";
import AdminDashboard from "./pages/admin/AdminDashboard.jsx";
import Approvals from "./pages/admin/Approvals.jsx";
import CreateAccount from "./pages/admin/CreateAccount.jsx";
import MedicineInventory from "./pages/admin/MedicineInventory.jsx";
import PharmacyDashboard from "./pages/admin/PharmacyDashboard.jsx";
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
import Signup from "./pages/Signup.jsx";
import { AppContext } from "./context/AppContext.jsx";

// The chart library is large, so only visitors to this page download it.
const SurgePrediction = lazy(() => import("./pages/admin/SurgePrediction.jsx"));

const RoleLayout = ({ items, role }) => {
  const { activeRole } = useContext(AppContext);

  if (activeRole !== role) {
    return <Navigate to={activeRole ? `/${activeRole}` : "/login"} replace />;
  }

  return (
    <AppShell items={items} role={role}>
      <Suspense fallback={<p role="status" className="text-sm text-ink-muted">Loading…</p>}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
};

// The departments that run the hospital. Pharmacy looks after medicines, so it has its own pages.
const OPERATIONS = ["Administration", "General Ward", "Radiology"];

/** Only hides pages. The server refuses the data behind them as well. */
const DepartmentRoute = ({ departments }) => {
  const { selectedAdmin } = useContext(AppContext);
  return departments.includes(selectedAdmin?.department) ? <Outlet /> : <Navigate to="/admin" replace />;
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
  const { selectedAdmin } = useContext(AppContext);
  const department = selectedAdmin?.department;
  const isPharmacy = department === "Pharmacy";
  const runsHospital = OPERATIONS.includes(department);

  const adminItems = [
    { to: "/admin", label: "Dashboard", icon: LayoutGrid, end: true },
    ...(department === "Administration" ? [
      { to: "/admin/approvals", label: "Approvals", icon: UserCheck },
      { to: "/admin/create-account", label: "Create Account", icon: UserPlus },
      { to: "/admin/access-log", label: "Access Log", icon: History },
    ] : []),
    ...(isPharmacy ? [{ to: "/admin/medicine-inventory", label: "Medicine Inventory", icon: Pill }] : []),
    ...(runsHospital ? [
      { to: "/admin/queue", label: "Queue", icon: ClipboardList },
      { to: "/admin/surge", label: "Surge Forecast", icon: LineChart },
      { to: "/admin/live-map", label: "Resource Monitoring", icon: Map },
    ] : []),
    { to: "/admin/dept-chat", label: "Department Chat", icon: MessagesSquare },
    ...(runsHospital ? [{ to: "/admin/emergency", label: "Emergency", icon: ShieldAlert }] : []),
  ];

  return (
    <>
    <a href="#content" className="sr-only z-50 rounded-lg bg-white px-4 py-3 font-semibold text-brand focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
      Skip to content
    </a>
    <Routes>
      <Route path="/" element={<Home />} />

      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />

      <Route
        path="/admin"
        element={<RoleLayout items={adminItems} role="admin" />}
      >
        <Route index element={isPharmacy ? <PharmacyDashboard /> : <AdminDashboard />} />
        <Route path="dept-chat" element={<DeptChat />} />
        <Route element={<DepartmentRoute departments={["Administration"]} />}>
          <Route path="approvals" element={<Approvals />} />
          <Route path="create-account" element={<CreateAccount />} />
          <Route path="access-log" element={<AccessLog />} />
        </Route>
        <Route element={<DepartmentRoute departments={["Pharmacy"]} />}>
          <Route path="medicine-inventory" element={<MedicineInventory />} />
        </Route>
        <Route element={<DepartmentRoute departments={OPERATIONS} />}>
          <Route path="queue" element={<QueueManager />} />
          <Route path="surge" element={<SurgePrediction />} />
          <Route path="live-map" element={<LiveMap />} />
          <Route path="emergency" element={<EmergencyControl />} />
        </Route>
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
    </>
  );
};

export default App;
