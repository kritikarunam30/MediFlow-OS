import axios from "axios";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
const SESSION_KEY = "mediflow.session";

// sessionStorage: signing in lasts for this tab only and ends when it closes.
export const readSession = () => {
  try {
    return JSON.parse(window.sessionStorage.getItem(SESSION_KEY)) || null;
  } catch {
    return null;
  }
};

export const writeSession = (session) => {
  if (session) {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } else {
    window.sessionStorage.removeItem(SESSION_KEY);
  }
};

// A free host puts the server to sleep when nobody uses it, and waking it takes about a minute.
const WAKE_SECONDS = import.meta.env.PROD ? 180 : 0;

const api = axios.create({ baseURL: API_URL, timeout: 90000 });

api.interceptors.request.use((config) => {
  const token = readSession()?.token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(undefined, (error) => {
  // An expired session, as opposed to a wrong password on the login form.
  if (error.response?.status === 401 && readSession()) {
    window.dispatchEvent(new Event("mediflow:signed-out"));
  }
  return Promise.reject(error);
});

/** Turn any request failure into one sentence a person can act on. */
export const errorMessage = (error, fallback = "Something went wrong. Please try again.") => {
  if (!error?.response) {
    return "Cannot reach the server. Check your connection and try again.";
  }
  const { detail } = error.response.data ?? {};
  if (typeof detail === "string") {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const field = String(detail[0].loc?.at(-1) ?? "").replaceAll("_", " ");
    return `Please check ${field || "the form"}: ${detail[0].msg.replace(/^Value error, /, "")}`;
  }
  return fallback;
};

/** Ask until the server answers. */
export const waitForServer = async (seconds = WAKE_SECONDS, pauseMs = 3000) => {
  const giveUpAt = Date.now() + seconds * 1000;
  for (;;) {
    try {
      return await api.get("/live");
    } catch (error) {
      // No answer, or one from the host instead of our server: it is still starting.
      const starting = !error.response || [502, 503, 504].includes(error.response.status);
      if (!starting || Date.now() >= giveUpAt) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }
};

let awake = null;
/** The same, once per visit: the public pages call it early and the forms wait for it. */
export const wakeServer = () => {
  awake ??= waitForServer().catch((error) => {
    awake = null; // so that sending the form again tries again
    throw error;
  });
  return awake;
};

export const login = async (username, password) => {
  await wakeServer();
  return api.post("/api/auth/login", { username, password });
};
export const signupPatient = async (payload) => {
  await wakeServer();
  return api.post("/api/auth/signup", payload);
};

export const getAdminStats = () => api.get("/api/admin/stats");
export const getAdminQueue = () => api.get("/api/admin/queue");
export const checkInVisit = (appointmentId) => api.post("/api/admin/queue/check-in", { appointment_id: appointmentId });
export const markQueueEntryDone = (entryId) => api.post(`/api/admin/queue/${entryId}/done`);
export const getSurgeForecast = (days) => api.post("/api/admin/surge-forecast/custom", { days });
export const getAdminLiveMap = () => api.get("/api/admin/live-map");
export const getAdminDepartments = () => api.get("/api/admin/departments");
export const createAdminPatient = (payload) => api.post("/api/admin/patients", payload);
export const createAdminDoctor = (payload) => api.post("/api/admin/doctors", payload);
export const getSignups = () => api.get("/api/admin/signups");
export const approveSignup = (accountId) => api.post(`/api/admin/signups/${accountId}/approve`);
export const declineSignup = (accountId) => api.post(`/api/admin/signups/${accountId}/decline`);
export const getAccessLog = (search, refusedOnly) =>
  api.get("/api/admin/access-log", { params: { search: search || undefined, refused_only: refusedOnly } });
export const getMedicineInventory = () => api.get("/api/admin/medicine-inventory");
export const getAdminEmergencyAlerts = () => api.get("/api/admin/emergency/alerts");
export const getAdminEmergencyProtocols = () => api.get("/api/admin/emergency/protocols");
export const getAdminEmergencyContacts = () => api.get("/api/admin/emergency/contacts");
export const getAdminEmergencyIncidents = () => api.get("/api/admin/emergency/incidents");
export const getAdminEmergencyPredictions = () => api.get("/api/admin/emergency/predictions");
export const acknowledgeEmergencyPrediction = (patientId) =>
  api.post(`/api/admin/emergency/predictions/${patientId}/acknowledge`);
export const getAllChat = () => api.get("/api/admin/chat/all");
export const sendChatMessage = (messageText) => api.post("/api/admin/chat", { message_text: messageText });

export const getDoctorDashboard = () => api.get("/api/doctor/dashboard");
export const getDoctorPatients = () => api.get("/api/doctor/patients");
export const getPatientRecord = (patientId) => api.get(`/api/doctor/patients/${patientId}/record`);
export const askAboutPatient = (patientId, question) =>
  api.post(`/api/doctor/patients/${patientId}/ask`, { question });
const jsonLines = (text, complete) => {
  const lines = String(text ?? "").split("\n");
  // While the answer is still arriving, the last line may be cut in half.
  return (complete ? lines : lines.slice(0, -1)).filter(Boolean).map((line) => JSON.parse(line));
};

/** The server sends one line of JSON per step. `onProgress` gets all events so far. */
export const prepareFollowUp = async (patientId, onProgress) => {
  try {
    const response = await api.post(`/api/doctor/patients/${patientId}/follow-up`, null, {
      responseType: "text",
      timeout: 120000,
      onDownloadProgress: ({ event }) => {
        if (event?.target?.status === 200) {
          onProgress(jsonLines(event.target.responseText, false));
        }
      },
    });
    return jsonLines(response.data, true);
  } catch (error) {
    if (typeof error.response?.data === "string") {
      try {
        error.response.data = JSON.parse(error.response.data);
      } catch {
        // Not JSON, so the general message is used.
      }
    }
    throw error;
  }
};
export const getDoctorFreeTimes = (day) => api.get("/api/doctor/free-times", { params: { day } });
export const approveFollowUp = (followUpId, payload) => api.post(`/api/doctor/follow-ups/${followUpId}/approve`, payload);
export const discardFollowUp = (followUpId) => api.post(`/api/doctor/follow-ups/${followUpId}/discard`);
export const getDoctorAppointmentsByStatus = () => api.get("/api/doctor/appointments-by-status");
export const getDoctorAppointmentsRange = (startDate, endDate) =>
  api.get("/api/doctor/appointments-range", { params: { start_date: startDate, end_date: endDate } });
export const updateDoctorAppointmentStatus = (appointmentId, status) =>
  api.put(`/api/doctor/appointment/${appointmentId}/status`, { status });
export const postDoctorScribe = (patientId, transcript) =>
  api.post("/api/doctor/scribe", { patient_id: patientId, transcript });
export const checkMedicines = (patientId, names) => api.post(`/api/doctor/patients/${patientId}/allergy-check`, { names });
export const saveConsultation = (payload) => api.post("/api/doctor/consultations", payload);
export const scribeSocketUrl = () => `${API_URL.replace(/^http/, "ws")}/api/ws/scribe`;

export const getPatientDashboard = () => api.get("/api/patient/dashboard");
export const getPatientHealthReport = () => api.get("/api/patient/health-report");
export const getPatientAvailableDoctors = () => api.get("/api/patient/doctors");
export const getPatientAvailableSlots = (doctorId, appointmentDate) =>
  api.get("/api/patient/available-slots", {
    params: { doctor_id: doctorId, appointment_date: appointmentDate },
  });
export const postPatientBookAppointment = (payload) => api.post("/api/patient/book-appointment", payload);
export const cancelPatientAppointment = (appointmentId) =>
  api.post(`/api/patient/appointments/${appointmentId}/cancel`);
export const reschedulePatientAppointment = (appointmentId, payload) =>
  api.post(`/api/patient/appointments/${appointmentId}/reschedule`, payload);

export default api;
