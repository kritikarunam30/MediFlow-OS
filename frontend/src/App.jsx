import { lazy, Suspense, useContext, useState } from "react";
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";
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

import DemoBar from "./components/DemoBar.jsx";
import Sidebar from "./components/Sidebar.jsx";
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
  const navigate = useNavigate();
  const { activeRole, signOut } = useContext(AppContext);

  if (activeRole !== role) {
    return <Navigate to={`/${activeRole ?? role}${activeRole ? "" : "/login"}`} replace />;
  }

  const handleRoleChange = (newRole) => {
    // Each role is a separate account, so switching means signing in again.
    signOut();
    navigate(`/${newRole}/login`);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        items={items}
        currentRole={role}
        onRoleChange={handleRoleChange}
      />
      <main className="flex-1 min-w-0 p-4 sm:p-8">
        <Suspense fallback={<p role="status" className="text-sm text-slate-500">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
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
  { to: "/patient/book", label: "Book Appointment", icon: CalendarCheck },
  { to: "/patient/health-report", label: "My Health Report", icon: FileText },
];

const App = () => {
  const { selectedAdmin } = useContext(AppContext);
  const [resets, setResets] = useState(0);
  const canCreateAccounts = selectedAdmin?.department === "Administration";

  const adminItems = [
    { to: "/admin", label: "Dashboard", icon: LayoutGrid, end: true },
    { to: "/admin/queue", label: "Queue", icon: ClipboardList },
    { to: "/admin/surge", label: "Surge Forecast", icon: LineChart },
    { to: "/admin/live-map", label: "Resource Monitoring", icon: Map },
    { to: "/admin/dept-chat", label: "Dept Chat", icon: MessagesSquare },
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
    <>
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
    </>
  );
};

export default App;
