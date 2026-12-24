import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import api, { errorMessage, getDemo, readSession, writeSession } from "../api/index.js";
import App from "../App.jsx";
import ErrorBoundary from "../components/ErrorBoundary.jsx";
import { AppProvider } from "../context/AppContext.jsx";
import { dateKey, showDay } from "../dates.js";

const doctorSession = { token: "t", role: "doctor", user: { id: 1, name: "Dr. Test", department: "OPD" } };
const adminSession = (department) => ({ token: "t", role: "admin", user: { id: 1, username: "a", department } });
const patients = [{ id: 7, name: "Asha Test", age: 40, visit_history: 1, summary: {} }];

const DEMO_OFF = { enabled: false, accounts: [] };
const DEMO_ON = {
  enabled: true,
  accounts: [
    { username: "dr.test", role: "doctor", label: "Doctor", description: "Dr. Test" },
    { username: "admin.test", role: "admin", label: "Admin", description: "Administration" },
  ],
};

let routes; // "METHOD /path" -> data, or a function that may throw
let sent;

const httpError = (status, detail) => Object.assign(new Error(String(status)), { response: { status, data: { detail } } });

beforeEach(() => {
  sent = [];
  routes = {};
  api.defaults.adapter = async (config) => {
    const key = `${config.method.toUpperCase()} ${config.url}`;
    sent.push({ key, auth: config.headers.Authorization, body: config.data && JSON.parse(config.data) });
    const answer = routes[key] ?? (key === "GET /api/demo" ? DEMO_OFF : undefined);
    if (answer === undefined) throw httpError(404, `No mock for ${key}`);
    return { data: typeof answer === "function" ? answer() : answer, status: 200, headers: {}, config };
  };
});

const open = (path) =>
  render(
    <AppProvider>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    </AppProvider>
  );

describe("signing in", () => {
  it.each(["admin", "doctor", "patient"])("asks for a login before showing the %s area", async (role) => {
    open(`/${role}`);
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(sent.map((request) => request.key)).toEqual(["GET /api/demo"]);
  });

  it("goes to the area of the account, not of the page used", async () => {
    routes = { "POST /api/auth/login": doctorSession, "GET /api/doctor/patients": { patients } };
    open("/patient/login");
    await userEvent.type(screen.getByLabelText("Username"), "dr.test");
    await userEvent.type(screen.getByLabelText("Password"), "password-1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Doctor Dashboard" })).toBeInTheDocument();
    expect(readSession().token).toBe("t");
  });

  it("shows why a login failed", async () => {
    routes = { "POST /api/auth/login": () => { throw httpError(401, "Incorrect username or password"); } };
    open("/doctor/login");
    await userEvent.type(screen.getByLabelText("Username"), "x");
    await userEvent.type(screen.getByLabelText("Password"), "y");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect username or password");
  });

  it("returns to the login page when the session has expired", async () => {
    writeSession(doctorSession);
    routes = { "GET /api/doctor/patients": () => { throw httpError(401, "Please sign in again"); } };
    open("/doctor/patients");
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(readSession()).toBeNull();
  });
});

describe("role areas", () => {
  it("sends a doctor away from admin pages", async () => {
    writeSession(doctorSession);
    open("/admin/queue");
    expect(await screen.findByRole("heading", { name: "Doctor Dashboard" })).toBeInTheDocument();
  });

  it("shows account creation to Administration only", async () => {
    routes = { "GET /api/admin/emergency/alerts": { alerts: [] } };
    writeSession(adminSession("Pharmacy"));
    const { unmount } = open("/admin");
    expect(screen.queryByRole("link", { name: "Create Account" })).toBeNull();
    unmount();
    writeSession(adminSession("Administration"));
    open("/admin");
    expect(await screen.findByRole("link", { name: "Create Account" })).toBeInTheDocument();
  });
});

describe("loading, empty and error states", () => {
  it("offers a retry that works", async () => {
    writeSession(doctorSession);
    let up = false;
    routes = { "GET /api/doctor/patients": () => { if (!up) throw new Error("network"); return { patients }; } };
    open("/doctor/patients");
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the server");
    up = true;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Asha Test")).toBeInTheDocument();
  });

  it("explains an empty list", async () => {
    writeSession(doctorSession);
    routes = { "GET /api/doctor/patients": { patients: [] } };
    open("/doctor/patients");
    expect(await screen.findByText(/No patients yet/)).toBeInTheDocument();
  });

  it("names the field in a validation error", () => {
    const error = httpError(422, [{ loc: ["body", "date_of_birth"], msg: "Value error, Enter a valid date of birth" }]);
    expect(errorMessage(error)).toBe("Please check date of birth: Enter a valid date of birth");
  });
});

describe("AI Scribe", () => {
  it("saves only after the doctor reviews and approves", async () => {
    writeSession(doctorSession);
    routes = {
      "GET /api/doctor/patients": { patients },
      "POST /api/doctor/scribe": { mode: "unavailable", transcript: "hello", notes: "PLAN:", medications: [] },
      "POST /api/doctor/consultations": { message: "Notes saved to Asha Test's record" },
    };
    vi.spyOn(console, "error");
    open("/doctor/ai-scribe");
    await userEvent.selectOptions(await screen.findByLabelText("Patient"), "7");
    await userEvent.type(screen.getByLabelText("Conversation transcript"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Draft notes" }));
    expect(await screen.findByText(/AI is unavailable/)).toBeInTheDocument();
    expect(sent.some((r) => r.key === "POST /api/doctor/consultations")).toBe(false);

    await userEvent.type(screen.getByLabelText("SOAP notes"), " rest");
    await userEvent.click(screen.getByRole("button", { name: "Approve and save to record" }));
    expect(await screen.findByText("Notes saved to Asha Test's record")).toBeInTheDocument();
    await waitFor(() => {
      const saved = sent.find((r) => r.key === "POST /api/doctor/consultations");
      expect(saved.body).toMatchObject({ patient_id: 7, soap_notes: "PLAN: rest" });
      expect(saved.auth).toBe("Bearer t");
    });
  });
});

describe("when something breaks", () => {
  it("shows a way out instead of an empty page", () => {
    const Broken = () => {
      throw new Error("inner detail");
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.addEventListener("error", (event) => event.preventDefault(), { once: true }); // keeps the test output short
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    expect(screen.getByRole("alert")).toHaveTextContent("This page stopped working");
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.queryByText(/inner detail/)).not.toBeInTheDocument();
  });

  it("refuses a recording that is too large before uploading it", async () => {
    writeSession(doctorSession);
    routes = { "GET /api/doctor/patients": { patients } };
    open("/doctor/ai-scribe");
    await userEvent.selectOptions(await screen.findByLabelText("Patient"), "7");
    await userEvent.click(screen.getByText("Upload audio"));
    const big = new File(["a"], "visit.mp3", { type: "audio/mpeg" });
    Object.defineProperty(big, "size", { value: 11 * 1024 * 1024 });
    await userEvent.upload(document.querySelector('input[type="file"]'), big);
    expect(await screen.findByText("Audio files must be 10 MB or smaller")).toBeInTheDocument();
    expect(sent.some((r) => r.key === "POST /api/doctor/scribe/audio")).toBe(false);
  });
});

describe("patient record and assistant", () => {
  const record = {
    patient: { id: "patient-7", name: "Asha Test", age: 40, blood_group: "O+", allergies: null },
    diagnoses: [], vaccinations: [], upcoming: [],
    medications: [{ id: "medicine-2", name: "Testamol", dosage: "5 mg", active: true, started: "2026-09-01", ended: null }],
    labs: [{ id: "lab-3", date: "2026-12-02", name: "Systolic BP", value: "138", unit: "mmHg" }],
    visits: [{ id: "note-5", date: "2026-12-02", notes: "SUBJECTIVE:\nAnkle swelling" }],
    changes: null,
    follow_ups: [],
  };
  const answer = (over) => ({ status: "answered", message: null, claims: [], removed_claims: 0, incomplete: false, retrieved: [], ...over });
  const start = (reply) => {
    writeSession(doctorSession);
    routes = {
      "GET /api/doctor/patients": { patients },
      "GET /api/doctor/patients/7/record": record,
      "POST /api/doctor/patients/7/ask": reply,
    };
    return open("/doctor/patients");
  };
  const ask = async () => {
    await userEvent.click(await screen.findByRole("link", { name: "Open record: Asha Test" }));
    await userEvent.click(await screen.findByRole("button", { name: "What changed since the last visit?" }));
  };

  it("links every statement to an item that is on the page", async () => {
    const { container } = start(answer({
      claims: [{ text: "Slipped two weeks ago.", noted_on: ["2026-12-02"], sources: [{ id: "note-5", label: "Visit note, 2 Dec 2026" }] }],
      removed_claims: 1,
    }));
    await ask();
    const link = await screen.findByRole("link", { name: "Visit note, 2 Dec 2026" });
    expect(container.querySelector(link.getAttribute("href"))).toHaveTextContent("Ankle swelling");
    expect(screen.getByText(/Slipped two weeks ago/)).toHaveTextContent("Note of 2 Dec 2026: Slipped two weeks ago.");
    expect(screen.getByText(/Removed because the source did not support it: 1 statement\./)).toBeInTheDocument();
    expect(sent.find((r) => r.key.endsWith("/ask")).body).toEqual({ question: "What changed since the last visit?" });
  });

  it("says when the records do not answer, and when some notes were not searched", async () => {
    start(answer({ status: "not_in_records", message: "The records you can see do not answer this.", incomplete: true }));
    await ask();
    expect(await screen.findByText("The records you can see do not answer this.")).toBeInTheDocument();
    expect(screen.getByText(/may be incomplete/)).toBeInTheDocument();
  });

  it("keeps the record usable when the assistant fails", async () => {
    start(() => { throw httpError(503, "The assistant is unavailable right now. The record itself still works."); });
    await ask();
    expect(await screen.findByRole("alert")).toHaveTextContent("The record itself still works");
    expect(screen.getByText("Systolic BP: 138 mmHg")).toBeInTheDocument();
    expect(screen.getByText(/does not diagnose or suggest treatment/)).toBeInTheDocument();
  });

  it("explains a record the doctor may not open", async () => {
    writeSession(doctorSession);
    routes = { "GET /api/doctor/patients/8/record": () => { throw httpError(404, "Patient not found"); } };
    open("/doctor/patients/8");
    expect(await screen.findByRole("alert")).toHaveTextContent("Patient not found");
    expect(screen.queryByText("MediFlow Assistant")).toBeNull();
  });
});

describe("follow-up", () => {
  const record = (over) => ({
    patient: { id: "patient-7", name: "Asha Test", age: 40, blood_group: "O+", allergies: null },
    diagnoses: [], vaccinations: [], upcoming: [], medications: [], labs: [], changes: null, follow_ups: [],
    visits: [{ id: "note-5", date: "2026-12-01", notes: "PLAN:\nRepeat the test in three months" }], ...over,
  });
  const draft = (over) => ({
    id: 3, kind: "new_visit", time: "2027-03-01 11:00", date: "2027-03-01", reason: "The plan says three months.", source: "note-5",
    lines: [{ text: "Please have your test repeated.", quote: "Repeat the test in three months" }], removed: [], missing: ["Walk daily."], failure: null, plan: "Repeat the test in three months. Walk daily.",
    message: { before: "Dear Asha Test,\n\nPlease come for a follow-up visit with Dr. Test on {time}.", after: "Please contact the hospital." },
    ...over,
  });
  const step = { tool: "list_booked_visits", input: {}, text: "Found no booked visit", result: [], ok: true };
  const refused = { tool: "submit_draft", input: {}, text: "Refused by the app", result: "it names a medicine", ok: false };
  const stream = (...events) => events.map((event) => `${JSON.stringify(event)}\n`).join("");
  const start = async (made, extra = {}) => {
    writeSession(doctorSession);
    let approved = false;
    routes = {
      "GET /api/doctor/patients/7/record": () =>
        record(approved ? { follow_ups: [{ id: "follow-up-3", date: "2027-03-01 11:00", text: "Dear Asha Test", delivery: "Simulated: not sent" }] } : {}),
      "POST /api/doctor/patients/7/follow-up": stream(
        { type: "step", step }, { type: "step", step: refused }, { type: "draft", follow_up: made }
      ),
      "GET /api/doctor/free-times": { free_times: ["09:00", "11:00"] },
      "POST /api/doctor/follow-ups/3/approve": () => {
        approved = true;
        return { message: "Visit booked.", follow_up: { text: "Dear Asha Test", delivery: "Simulated: not sent" } };
      },
      "POST /api/doctor/follow-ups/3/discard": { message: "Discarded. Nothing was booked." },
      ...extra,
    };
    open("/doctor/patients/7");
    await userEvent.click(await screen.findByRole("button", { name: "Prepare a follow-up" }));
  };
  const posts = () => sent.filter((r) => r.key.startsWith("POST")).map((r) => r.key);

  it("shows the steps and books only what the doctor approved", async () => {
    await start(draft());
    expect(await screen.findByText("Found no booked visit")).toBeInTheDocument();
    expect(screen.getByText("Refused by the app: it names a medicine")).toBeInTheDocument();
    expect(screen.getByText(/on Monday, 1 March 2027 at 11:00 AM/)).toBeInTheDocument();
    expect(screen.getByText(/restates your plan: “Repeat the test in three months”/)).toBeInTheDocument();
    expect(screen.getByText("Repeat the test in three months. Walk daily.")).toBeInTheDocument();
    expect(screen.getByText(/Not in the draft message: “Walk daily.”/)).toBeInTheDocument();
    expect(posts()).toEqual(["POST /api/doctor/patients/7/follow-up"]);

    await userEvent.selectOptions(await screen.findByLabelText("Time"), "09:00");
    expect(screen.getByText(/on Monday, 1 March 2027 at 9:00 AM/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Extra lines for the patient"), " Thank you.");
    await userEvent.click(screen.getByRole("button", { name: "Approve and book" }));
    expect(await screen.findByText("Visit booked.")).toBeInTheDocument();
    expect(sent.find((r) => r.key.endsWith("/approve")).body).toEqual({
      appointment_date: "2027-03-01", appointment_time: "09:00", note: "Please have your test repeated. Thank you.",
    });
    expect(await screen.findByRole("heading", { name: "Approved follow-ups" })).toBeInTheDocument();
    expect(screen.getAllByText("Simulated: not sent").length).toBe(2);
  });

  it("makes the doctor choose when there is no date, also after a failure", async () => {
    await start(draft({ time: null, date: null, lines: [], failure: "The assistant is unavailable right now." }));
    expect(await screen.findByText(/You can finish this by hand/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve and book" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2027-01-04" } });
    await screen.findByRole("option", { name: "9:00 AM" });
    await userEvent.selectOptions(screen.getByLabelText("Time"), "09:00");
    expect(screen.getByRole("button", { name: "Approve and book" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(await screen.findByText("Discarded. Nothing was booked.")).toBeInTheDocument();
    expect(posts().some((key) => key.endsWith("/approve"))).toBe(false);
  });

  it("keeps the draft when the time was taken meanwhile", async () => {
    await start(draft(), { "POST /api/doctor/follow-ups/3/approve": () => { throw httpError(409, "Selected time slot is not available"); } });
    await screen.findByRole("option", { name: "11:00 AM" });
    routes["GET /api/doctor/free-times"] = { free_times: ["09:00"] };
    await userEvent.click(screen.getByRole("button", { name: "Approve and book" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Selected time slot is not available");
    await waitFor(() => expect(screen.queryByRole("option", { name: "11:00 AM" })).toBeNull());
    expect(screen.getByRole("button", { name: "Approve and book" })).toBeDisabled();
  });

  it("approves a reminder without asking for a time", async () => {
    await start(draft({ kind: "reminder", time: "2026-12-29 16:30", date: null }));
    expect(await screen.findByText(/on Tuesday, 29 December 2026 at 4:30 PM/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Date")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Approve reminder" }));
    await screen.findByText("Visit booked.");
    expect(sent.find((r) => r.key.endsWith("/approve")).body).toEqual({ note: "Please have your test repeated." });
  });

  it("shows the server's reason when it refuses to start", async () => {
    await start(draft(), {
      "POST /api/doctor/patients/7/follow-up": () => {
        throw Object.assign(new Error("429"), { response: { status: 429, data: '{"detail":"Too many AI requests."}' } });
      },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many AI requests.");
  });
});

describe("demo mode", () => {
  it("keeps trying while a sleeping server starts, but not after a real answer", async () => {
    const answers = [
      () => { throw new Error("network"); },
      () => { throw httpError(502, "starting"); },
      () => DEMO_ON,
    ];
    routes = { "GET /api/demo": () => answers.shift()() };
    expect((await getDemo(5, 1)).data).toEqual(DEMO_ON);

    routes = { "GET /api/demo": () => { throw httpError(429, "slow down"); } };
    await expect(getDemo(5, 1)).rejects.toThrow("429");
    expect(sent).toHaveLength(4);

    routes = { "GET /api/demo": () => { throw new Error("network"); } };
    await expect(getDemo(0.05, 1)).rejects.toThrow("network");
  });

  it("labels the data as fictional and signs in with one click", async () => {
    routes = {
      "GET /api/demo": DEMO_ON,
      "POST /api/demo/login": { ...doctorSession, demo: true },
      "GET /api/doctor/patients": { patients },
    };
    open("/");
    expect(screen.getByText("Demo: fictional data")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: /Open as Doctor/ }));
    expect(await screen.findByRole("heading", { name: "Doctor Dashboard" })).toBeInTheDocument();
    expect(sent.find((r) => r.key === "POST /api/demo/login").body).toEqual({ username: "dr.test" });
    expect(screen.getByText("Demo: fictional data")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset demo data" })).toBeNull();
  });

  it("offers only the matching accounts on each sign-in page", async () => {
    routes = { "GET /api/demo": DEMO_ON };
    open("/doctor/login");
    expect(await screen.findByRole("button", { name: /Open as Doctor/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open as Admin/ })).toBeNull();
  });

  it("shows no demo label or buttons when the server has it turned off", async () => {
    open("/");
    await waitFor(() => expect(screen.queryByText("Demo: fictional data")).toBeNull());
    expect(screen.queryByText(/Try the demo/)).toBeNull();
  });

  it("keeps the label and offers a retry when the server cannot be reached", async () => {
    let up = false;
    routes = { "GET /api/demo": () => { if (!up) throw new Error("network"); return DEMO_ON; } };
    open("/");
    expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the server");
    expect(screen.getByText("Demo: fictional data")).toBeInTheDocument();
    up = true;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Open as Doctor/ })).toBeInTheDocument();
  });

  it("resets after confirmation, keeps the admin signed in and reloads the screen", async () => {
    writeSession({ ...adminSession("Administration"), demo: true });
    let queue = [];
    routes = {
      "GET /api/demo": DEMO_ON,
      "GET /api/admin/emergency/alerts": { alerts: [] },
      "GET /api/admin/queue": () => ({ queue }),
      "POST /api/demo/reset": { ...adminSession("Administration"), token: "new", demo: true },
    };
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    open("/admin/queue");
    const button = await screen.findByRole("button", { name: "Reset demo data" });
    await userEvent.click(button);
    expect(sent.some((r) => r.key === "POST /api/demo/reset")).toBe(false);

    confirm.mockReturnValue(true);
    queue = [{ id: 1, name: "Restored Person", token_no: "T-001", department: "OPD", wait_time: 5, status: "Waiting" }];
    await userEvent.click(button);
    expect(await screen.findByText("The demo data was reset.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Mark Done" })).toBeInTheDocument();
    expect(readSession().token).toBe("new");
  });

  it("does not let a demo admin submit the account form", async () => {
    writeSession({ ...adminSession("Administration"), demo: true });
    routes = {
      "GET /api/demo": DEMO_ON,
      "GET /api/admin/emergency/alerts": { alerts: [] },
      "GET /api/admin/departments": { departments: [] },
    };
    open("/admin/create-account");
    expect(await screen.findByText(/turned off in the demo/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create patient" })).toBeDisabled();
  });
});

describe("booking", () => {
  const soon = dateKey(new Date(Date.now() + 5 * 86400000)); // booking is open for three months
  const visit = { id: 4, doctor_id: 2, doctor: "Dr. Test", department: "OPD", date: "2099-03-02", time: "09:30 AM", complaint: "Cough", status: "Active" };
  const dashboard = (over) => ({
    patient: { name: "Asha Test" }, linked_doctor: null, upcoming_appointments: [visit], past_appointments: [],
    current_medications: [], recent_prescriptions: [], recent_consultations: [], ...over,
  });
  const patientSession = { token: "t", role: "patient", user: { id: 7, name: "Asha Test" } };
  const times = () => Object.fromEntries([["GET /api/patient/available-slots", { available_slots: ["09:00", "16:30"] }]]);

  it("books with labelled fields, then says so and leads to the visits", async () => {
    writeSession(patientSession);
    routes = {
      ...times(),
      "GET /api/patient/doctors": [{ id: 2, name: "Dr. Test", specialization: "General", department: "OPD" }],
      "POST /api/patient/book-appointment": {
        appointment: { doctor_name: "Dr. Test", department: "OPD", date: soon, time: "04:30 PM", complaint: null },
      },
    };
    open("/patient/book");
    await userEvent.selectOptions(await screen.findByLabelText("Doctor"), "2");
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2099-01-05" } });
    expect(screen.getByText(/^Choose a date from today to/)).toBeInTheDocument();
    expect(sent.some((r) => r.key === "GET /api/patient/available-slots")).toBe(false);
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: soon } });
    await userEvent.click(await screen.findByRole("radio", { name: "4:30 PM" }));
    await userEvent.click(screen.getByRole("button", { name: "Book visit" }));
    const done = await screen.findByRole("status");
    expect(done).toHaveTextContent(`${showDay(soon)} at 4:30 PM with Dr. Test, OPD.`);
    expect(done).toHaveFocus();
    expect(screen.getByRole("link", { name: "See my visits" })).toHaveAttribute("href", "/patient");
    expect(sent.find((r) => r.key.startsWith("POST")).body).toMatchObject({ doctor_id: 2, appointment_date: soon, appointment_time: "16:30" });
  });

  it("asks before cancelling a visit", async () => {
    writeSession(patientSession);
    let upcoming = [visit];
    routes = {
      "GET /api/patient/dashboard": () => dashboard({ upcoming_appointments: upcoming }),
      "POST /api/patient/appointments/4/cancel": () => { upcoming = []; return { message: "Cancelled" }; },
    };
    open("/patient");
    const cancel = await screen.findByRole("button", { name: "Cancel visit" });
    const cancelled = () => sent.some((r) => r.key.endsWith("/cancel"));
    await userEvent.click(cancel);
    expect(screen.getByRole("button", { name: "Keep the visit" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Cancel visit" })).toHaveFocus();
    expect(cancelled()).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: "Cancel visit" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    expect(await screen.findByText(/on 2 Mar 2099 is cancelled/)).toBeInTheDocument();
    expect(cancelled()).toBe(true);
    expect(await screen.findByText("You have no visits booked.")).toBeInTheDocument();
  });

  it("offers fresh times when the chosen one was taken meanwhile", async () => {
    writeSession(patientSession);
    routes = {
      ...times(),
      "GET /api/patient/dashboard": dashboard(),
      "POST /api/patient/appointments/4/reschedule": () => { throw httpError(409, "Selected time slot is not available"); },
    };
    open("/patient");
    await userEvent.click(await screen.findByRole("button", { name: "Reschedule" }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: soon } });
    await userEvent.click(await screen.findByRole("radio", { name: "9:00 AM" }));
    routes["GET /api/patient/available-slots"] = { available_slots: ["16:30"] };
    await userEvent.click(screen.getByRole("button", { name: "Move visit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Selected time slot is not available");
    await waitFor(() => expect(screen.queryByRole("radio", { name: "9:00 AM" })).toBeNull());
    expect(screen.getByRole("radio", { name: "4:30 PM" })).not.toBeChecked();
  });
});

describe("finding your way", () => {
  const visits = { active_appointments: [{ id: 9, patient_id: 7, patient_name: "Asha Test", patient_age: 40, date: "2099-01-05", time: "10:00 AM" }], completed_appointments: [] };

  it("completes a visit in one step and can undo it", async () => {
    writeSession(doctorSession);
    routes = { "GET /api/doctor/appointments-by-status": visits, "PUT /api/doctor/appointment/9/status": {} };
    open("/doctor");
    await userEvent.click(await screen.findByRole("button", { name: /^Mark completed: Asha Test/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Asha Test's visit is open again.")).toBeInTheDocument();
    expect(sent.filter((r) => r.key.endsWith("/9/status")).map((r) => r.body.status)).toEqual(["Completed", "Scheduled"]);
  });

  it("starts each page at its heading and names the tab", async () => {
    writeSession(doctorSession);
    routes = { "GET /api/doctor/patients": { patients } };
    open("/doctor");
    expect(document.title).toBe("Doctor Dashboard | MediFlow OS");
    await userEvent.click(screen.getByRole("link", { name: "My Patients" }));
    expect(screen.getByRole("heading", { name: "My Patients", level: 1 })).toHaveFocus();
    expect(document.title).toBe("My Patients | MediFlow OS");
  });

  it("opens the scribe with the patient chosen", async () => {
    writeSession(doctorSession);
    routes = { "GET /api/doctor/patients": { patients } };
    open("/doctor/ai-scribe?patient=7");
    expect(await screen.findByLabelText("Patient")).toHaveValue("7");
  });

  it("says that switching role signs you out, and closes with Escape", async () => {
    writeSession(doctorSession);
    open("/doctor");
    const button = screen.getByRole("button", { name: "Switch role" });
    await userEvent.click(button);
    expect(screen.getByText("You will be signed out.")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText("You will be signed out.")).toBeNull();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("button", { name: "Sign in as patient" }));
    expect(await screen.findByRole("heading", { name: "Patient sign in" })).toBeInTheDocument();
    expect(readSession()).toBeNull();
  });
});
