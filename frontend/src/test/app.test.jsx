import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import api, { errorMessage, readSession, waitForServer, writeSession } from "../api/index.js";
import App from "../App.jsx";
import ErrorBoundary from "../components/ErrorBoundary.jsx";
import { AppProvider } from "../context/AppContext.jsx";
import { dateKey, showDay } from "../dates.js";

const doctorSession = { token: "t", role: "doctor", user: { id: 1, name: "Dr. Test", department: "OPD" } };
const adminSession = (department) => ({ token: "t", role: "admin", user: { id: 1, username: "a", department } });
const patients = [{ id: 7, name: "Asha Test", age: 40, visit_history: 1, summary: {} }];

let routes; // "METHOD /path" -> data, or a function that may throw
let sent;

const httpError = (status, detail) => Object.assign(new Error(String(status)), { response: { status, data: { detail } } });

beforeEach(() => {
  sent = [];
  routes = {};
  api.defaults.adapter = async (config) => {
    const key = `${config.method.toUpperCase()} ${config.url}`;
    sent.push({ key, auth: config.headers.Authorization, params: config.params, body: config.data && JSON.parse(config.data) });
    const answer = routes[key] ?? (key === "GET /live" ? { status: "running" } : undefined);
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
    expect(sent.map((request) => request.key).filter((key) => key !== "GET /live")).toEqual([]);
  });

  it("opens the area of the account", async () => {
    routes = { "POST /api/auth/login": doctorSession, "GET /api/doctor/patients": { patients } };
    open("/login");
    await userEvent.type(screen.getByLabelText("Username"), "dr.test");
    await userEvent.type(screen.getByLabelText("Password"), "password-1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Doctor Dashboard" })).toBeInTheDocument();
    expect(readSession().token).toBe("t");
  });

  it("shows why a login failed", async () => {
    routes = { "POST /api/auth/login": () => { throw httpError(401, "Incorrect username or password"); } };
    open("/login");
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

describe("the pharmacy", () => {
  const inventory = [
    { id: 1, name: "Testamol 500mg", category: "Analgesic", stock: 420, unit: "tablets", reorder_level: 120, expiry_date: "2027-07-01", status: "In stock" },
    { id: 2, name: "Lowstatin 10mg", category: "Lipid-lowering", stock: 48, unit: "tablets", reorder_level: 60, expiry_date: "2027-03-01", status: "Low stock" },
  ];
  beforeEach(() => {
    writeSession(adminSession("Pharmacy"));
    routes = { "GET /api/admin/medicine-inventory": { inventory } };
  });

  it("has its own menu and dashboard, and asks for nothing else", async () => {
    open("/admin");
    expect(await screen.findByText("48 tablets left, reorder at 60")).toBeInTheDocument();
    expect(screen.queryByText("Testamol 500mg")).toBeNull();
    const menu = screen.getByRole("navigation", { name: "Pages" });
    expect([...menu.querySelectorAll("a")].map((link) => link.textContent)).toEqual(["Dashboard", "Medicine Inventory", "Department Chat"]);
    expect(sent.map((request) => request.key)).toEqual(["GET /api/admin/medicine-inventory"]);
  });

  it.each(["queue", "surge", "live-map", "emergency"])("is sent back from the address /admin/%s", async (page) => {
    open(`/admin/${page}`);
    expect(await screen.findByRole("heading", { name: "Pharmacy Dashboard" })).toBeInTheDocument();
  });
});

describe("the surge forecast", () => {
  it("says why the numbers go up and down", async () => {
    writeSession(adminSession("Administration"));
    routes = {
      "GET /api/admin/emergency/alerts": { alerts: [] },
      "POST /api/admin/surge-forecast/custom": {
        dates: ["2027-01-04", "2027-01-05"], predicted: [174, 165], upper: [190, 180], lower: [150, 145], threshold: 120,
        why: { summary: ["Monday, 2027-01-04 is the busiest day.", "The daily number slowly rises."], days: ["Mondays usually bring more", "Tuesdays are about average"] },
        model_info: { model_type: "Prophet (Time-Series)", last_trained: "2027-01-03", training_days: 181 },
      },
    };
    open("/admin/surge");
    // This page loads the chart library first, which can take longer than the usual second.
    expect(await screen.findByRole("heading", { name: "Why these numbers" }, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.getByText("Monday, 4 Jan 2027 is the busiest day.")).toBeInTheDocument();
    expect(screen.getByText("The daily number slowly rises.")).toBeInTheDocument();
  }, 20_000);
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

describe("finding a patient for the scribe", () => {
  const people = [
    { id: 7, name: "Asha Test", age: 40 }, { id: 8, name: "Ravi Ashok Kumar", age: 51 }, { id: 9, name: "Leela Nair", age: 33 },
  ].map((person) => ({ ...person, summary: {} }));
  const start = async (path = "/doctor/ai-scribe") => {
    writeSession(doctorSession);
    routes = {
      "GET /api/doctor/patients": { patients: people },
      "POST /api/doctor/scribe": { mode: "ai", transcript: "hello", notes: "PLAN: rest", medications: [] },
    };
    open(path);
    return screen.findByRole("combobox", { name: "Patient" });
  };
  const options = () => screen.queryAllByRole("option").map((option) => option.textContent);

  it("offers matches while the doctor types, and takes one with the keyboard", async () => {
    const field = await start();
    await userEvent.type(field, "ash");
    expect(options()).toEqual(["Asha TestAge 40", "Ravi Ashok KumarAge 51"]);
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("Ravi Ashok Kumar");
    expect(field).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { selected: true }).id);
    await userEvent.keyboard("{Enter}");
    expect(field).toHaveValue("Ravi Ashok Kumar, age 51");
    expect(options()).toEqual([]);

    await userEvent.type(screen.getByLabelText("Conversation transcript"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Draft notes" }));
    await screen.findByLabelText("SOAP notes");
    expect(sent.find((r) => r.key === "POST /api/doctor/scribe").body.patient_id).toBe(8);
  });

  it("takes a click, and says so when nobody matches", async () => {
    const field = await start();
    await userEvent.type(field, "zz");
    expect(screen.getByText(/No patient found/)).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, "nair lee");
    await userEvent.click(screen.getByRole("option", { name: /Leela Nair/ }));
    expect(field).toHaveValue("Leela Nair, age 33");
  });

  it("needs a pick or the whole name before notes can be drafted", async () => {
    const field = await start();
    await userEvent.type(screen.getByLabelText("Conversation transcript"), "hello");
    const draft = screen.getByRole("button", { name: "Draft notes" });
    await userEvent.type(field, "ash");
    await userEvent.tab();
    expect(draft).toBeDisabled();
    await userEvent.clear(field);
    await userEvent.type(field, "asha test");
    await userEvent.tab();
    expect(field).toHaveValue("Asha Test, age 40");
    expect(draft).toBeEnabled(); // the text typed before the pick is still there
  });

  it("keeps the patient and the draft when the doctor types but picks nobody", async () => {
    const field = await start("/doctor/ai-scribe?patient=7");
    await userEvent.type(screen.getByLabelText("Conversation transcript"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Draft notes" }));
    expect(await screen.findByLabelText("SOAP notes")).toHaveValue("PLAN: rest");
    await userEvent.click(field);
    await userEvent.keyboard("leela");
    await userEvent.tab();
    expect(field).toHaveValue("Asha Test, age 40");
    expect(screen.getByLabelText("SOAP notes")).toHaveValue("PLAN: rest");
    await userEvent.click(field);
    await userEvent.keyboard("leela{Enter}"); // another patient, so the draft goes
    expect(field).toHaveValue("Leela Nair, age 33");
    expect(screen.queryByLabelText("SOAP notes")).toBeNull();
  });

  it("has no upload any more", async () => {
    await start();
    expect(screen.getByRole("group", { name: "Input method" })).toHaveTextContent(/^TextRecord$/);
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
    await userEvent.type(await screen.findByLabelText("Patient"), "asha{Enter}");
    await userEvent.type(screen.getByLabelText("Conversation transcript"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Draft notes" }));
    expect(await screen.findByText(/AI is unavailable/)).toBeInTheDocument();
    expect(sent.some((r) => r.key === "POST /api/doctor/consultations")).toBe(false);

    // Only a heading so far, which is not a note.
    const save = screen.getByRole("button", { name: "Approve and save to record" });
    expect(save).toBeDisabled();
    expect(screen.getByText("To save, write something in the SOAP notes.")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("SOAP notes"), " rest");
    expect(screen.queryByText("To save, write something in the SOAP notes.")).toBeNull();
    await userEvent.click(save);
    expect(await screen.findByText("Notes saved to Asha Test's record")).toBeInTheDocument();
    await waitFor(() => {
      const saved = sent.find((r) => r.key === "POST /api/doctor/consultations");
      expect(saved.body).toMatchObject({ patient_id: 7, soap_notes: "PLAN: rest" });
      expect(saved.auth).toBe("Bearer t");
    });
  });

  it("updates the record with what the doctor approved, and only that", async () => {
    writeSession(doctorSession);
    const today = dateKey(new Date());
    const asha = {
      ...patients[0], existing_conditions: ["Asthma"], tests: [{ name: "Peak flow", unit: "L/min" }],
      open_visits: [{ id: 31, date: today, time: "04:30 PM" }, { id: 30, date: "2026-01-05", time: "10:00 AM" }],
      current_medications: [{ id: 5, name: "Testamol", dosage: "5 mg" }, { id: 6, name: "Oldamol", dosage: null }],
    };
    routes = {
      "GET /api/doctor/patients": { patients: [asha] },
      "POST /api/doctor/scribe": {
        mode: "ai", transcript: "hello", notes: "PLAN: rest", medications: [{ name: "Newamol", dosage: "1 mg", frequency: "daily" }],
        entities: { diagnoses: ["asthma", "Migraine", "Flu"] },
      },
      "POST /api/doctor/consultations": { message: "Notes saved to Asha Test's record", changes: ["Completed the visit of 2026-01-05", "Stopped Oldamol"] },
    };
    open("/doctor/ai-scribe?patient=7&visit=30");
    await userEvent.type(await screen.findByLabelText("Conversation transcript"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Draft notes" }));

    // The link named the older visit. A diagnosis is offered only if it is new, and never added by itself.
    expect(await screen.findByLabelText(/^Visit/)).toHaveValue("30");
    expect(screen.queryByRole("button", { name: "Add asthma" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add Flu" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add Migraine" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Stop Oldamol" }));
    await userEvent.click(screen.getByRole("button", { name: "Add result" }));
    await userEvent.type(screen.getByLabelText("Test"), "peak flow");
    await userEvent.type(screen.getByLabelText("value"), "210");
    expect(screen.getByLabelText("unit")).toHaveValue("L/min");
    await userEvent.click(screen.getByRole("button", { name: "Add medicine" })); // left empty, so it is not sent
    await userEvent.click(screen.getByRole("button", { name: "Approve and save to record" }));

    expect(await screen.findByText("Completed the visit of 5 Jan 2026")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the record" })).toHaveAttribute("href", "/doctor/patients/7");
    expect(sent.find((r) => r.key === "POST /api/doctor/consultations").body).toEqual({
      patient_id: 7, transcript: "hello", soap_notes: "PLAN: rest", appointment_id: 30, stopped_medications: [6], diagnoses: ["Migraine"],
      medications: [{ name: "Newamol", dosage: "1 mg", frequency: "daily" }], results: [{ name: "peak flow", value: "210", unit: "L/min" }],
    });
  });

  it("warns about an allergy and saves only with a reason", async () => {
    writeSession(doctorSession);
    routes = {
      "GET /api/doctor/patients": { patients: [{ ...patients[0], allergies: "Penicillin" }] },
      "POST /api/doctor/scribe": { mode: "ai", transcript: "hello", notes: "PLAN: rest", medications: [{ name: "Amoxicillin" }] },
      "POST /api/doctor/patients/7/allergy-check": { warnings: [{ name: "Amoxicillin", text: "Amoxicillin is a penicillin." }] },
      "POST /api/doctor/consultations": { message: "Saved", changes: [] },
    };
    open("/doctor/ai-scribe?patient=7");
    await userEvent.type(await screen.findByLabelText("Conversation transcript"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Draft notes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Allergy warning. Amoxicillin is a penicillin.");
    const save = screen.getByRole("button", { name: "Approve and save to record" });
    expect(save).toBeDisabled();
    expect(screen.getByText("To save, give a reason for Amoxicillin, or remove it.")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Reason to prescribe it anyway"), "Tolerated in 2024");
    await userEvent.click(save);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(sent.find((r) => r.key === "POST /api/doctor/consultations").body.medications).toEqual([{ name: "Amoxicillin", allergy_reason: "Tolerated in 2024" }]);
  });

  it("shows why saving failed beside the button and keeps the draft", async () => {
    writeSession(doctorSession);
    routes = {
      "GET /api/doctor/patients": { patients },
      "POST /api/doctor/scribe": { mode: "ai", transcript: "hello", notes: "PLAN: rest", medications: [] },
      "POST /api/doctor/consultations": () => { throw httpError(409, "This visit is finished or already has a note."); },
    };
    open("/doctor/ai-scribe?patient=7");
    await userEvent.type(await screen.findByLabelText("Conversation transcript"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Draft notes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Approve and save to record" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This visit is finished or already has a note.");
    expect(alert).toHaveFocus();
    expect(screen.getByLabelText("SOAP notes")).toHaveValue("PLAN: rest");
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

  it("draws a test that was done more than once, and still lists every result", async () => {
    start(answer());
    routes["GET /api/doctor/patients/7/record"] = {
      ...record, labs: [...record.labs, { id: "lab-1", date: "2026-09-02", name: "Systolic BP", value: "150", unit: "mmHg" }],
    };
    await userEvent.click(await screen.findByRole("link", { name: "Open record: Asha Test" }));
    expect(await screen.findByRole("heading", { name: "Results over time" })).toBeInTheDocument();
    expect(screen.getByText("150 mmHg on 2 Sep 2026, 138 mmHg on 2 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText("Systolic BP: 150 mmHg")).toBeInTheDocument();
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

describe("the public pages", () => {
  it("lead to signing in and signing up", async () => {
    open("/");
    expect(screen.getByRole("heading", { level: 1, name: "One system for the whole hospital visit" })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("link", { name: "Create a patient profile" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Create a patient profile" })).toHaveFocus();
    await userEvent.click(screen.getByRole("link", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toHaveFocus();
  });

  it("keep trying while a sleeping server starts, but not after a real answer", async () => {
    const answers = [
      () => { throw new Error("network"); },
      () => { throw httpError(502, "starting"); },
      () => ({ status: "running" }),
    ];
    routes = { "GET /live": () => answers.shift()() };
    expect((await waitForServer(5, 1)).data).toEqual({ status: "running" });

    routes = { "GET /live": () => { throw httpError(429, "slow down"); } };
    await expect(waitForServer(5, 1)).rejects.toThrow("429");
    expect(sent).toHaveLength(4);

    routes = { "GET /live": () => { throw new Error("network"); } };
    await expect(waitForServer(0.05, 1)).rejects.toThrow("network");
  });

  it("tell a new patient to wait for approval, and do not sign them in", async () => {
    routes = { "POST /api/auth/signup": { status: "waiting" } };
    open("/signup");
    await userEvent.type(screen.getByLabelText("Full name *"), "Asha Test");
    await userEvent.type(screen.getByLabelText("Username *"), "asha.test");
    await userEvent.type(screen.getByLabelText(/^Password/), "password-1");
    fireEvent.change(screen.getByLabelText("Date of birth *"), { target: { value: "2000-01-31" } });
    await userEvent.click(screen.getByRole("button", { name: "Send for approval" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Your profile is waiting for approval" })).toHaveFocus();
    expect(sent.find((r) => r.key === "POST /api/auth/signup").body).toMatchObject({ username: "asha.test", date_of_birth: "2000-01-31" });
    expect(readSession()).toBeNull();
    expect(screen.getByRole("link", { name: "Go to sign in" })).toHaveAttribute("href", "/login");
  });
});

describe("approving sign-ups", () => {
  const person = (id, name) => ({ id, name, username: `user${id}`, date_of_birth: "2000-01-31", phone: null, email: null, requested_at: "2026-12-24T03:00:00Z" });
  const start = (more) => {
    let waiting = [person(1, "Asha Test"), person(2, "Ravi Test")];
    const decided = (id, message) => () => { waiting = waiting.filter((p) => p.id !== id); return { message }; };
    writeSession(adminSession("Administration"));
    routes = {
      "GET /api/admin/emergency/alerts": { alerts: [] },
      "GET /api/admin/signups": () => ({ signups: waiting }),
      "POST /api/admin/signups/1/approve": decided(1, "Asha Test can sign in now"),
      "POST /api/admin/signups/2/decline": decided(2, "The profile of Ravi Test was deleted"),
      ...more,
    };
  };

  it("approves with one press, but asks before deleting a profile", async () => {
    start();
    open("/admin/approvals");
    await userEvent.click(await screen.findByRole("button", { name: "Approve Asha Test" }));
    expect(await screen.findByText("Asha Test can sign in now.")).toHaveFocus();
    expect(screen.queryByRole("heading", { name: "Asha Test" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Decline Ravi Test" }));
    expect(sent.some((r) => r.key.endsWith("/decline"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Yes, decline" }));
    expect(await screen.findByText("The profile of Ravi Test was deleted.")).toBeInTheDocument();
    expect(await screen.findByText("Nobody is waiting for approval.")).toBeInTheDocument();
  });

  it("explains it when another admin was faster", async () => {
    start({ "POST /api/admin/signups/1/approve": () => { throw httpError(409, "Another admin has already decided about this profile"); } });
    open("/admin/approvals");
    await userEvent.click(await screen.findByRole("button", { name: "Approve Asha Test" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Another admin has already decided");
    expect(sent.filter((r) => r.key === "GET /api/admin/signups")).toHaveLength(2);
  });

  it("is announced on the dashboard of Administration only", async () => {
    const stats = { patients_waiting: 0, departments_on_alert: 0, avg_wait_time_min: 0, visits_today: 0, signups_waiting: 2 };
    start({ "GET /api/admin/stats": stats });
    const { unmount } = open("/admin");
    expect(await screen.findByRole("link", { name: "Open approvals" })).toHaveAttribute("href", "/admin/approvals");
    unmount();
    writeSession(adminSession("General Ward"));
    open("/admin");
    expect(await screen.findByText("Waiting in the queue")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open approvals" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Approvals" })).toBeNull();
  });
});

describe("the access log", () => {
  it("shows who used which record, and searches on the server", async () => {
    writeSession(adminSession("Administration"));
    routes = {
      "GET /api/admin/emergency/alerts": { alerts: [] },
      "GET /api/admin/access-log": {
        more: true,
        entries: [
          { id: 2, at: "2026-01-05T04:30:00Z", doctor: "Dr. Other", patient: "Asha Test", action: "Refused: not a patient of this doctor", allowed: false },
          { id: 1, at: "2026-01-05T04:00:00Z", doctor: "Dr. Test", patient: "Asha Test", action: "Opened the record", allowed: true },
        ],
      },
    };
    open("/admin/access-log");
    expect(await screen.findByText("Opened the record")).toBeInTheDocument();
    expect(screen.getByText("Refused: not a patient of this doctor")).toBeInTheDocument();
    expect(screen.getByText(/These are the latest 2/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Search by doctor or patient"), "asha");
    await userEvent.click(screen.getByRole("button", { name: "Refused" }));
    const asked = () => sent.filter((r) => r.key === "GET /api/admin/access-log").map((r) => r.params);
    await waitFor(() => expect(asked().at(-1)).toEqual({ search: "asha", refused_only: true }));
    expect(asked().filter((params) => params.search).length).toBeLessThanOrEqual(2); // not one request per letter
  });

  it("is for Administration only", async () => {
    writeSession(adminSession("Pharmacy"));
    routes = { "GET /api/admin/emergency/alerts": { alerts: [] } };
    open("/admin/access-log");
    expect(await screen.findByRole("heading", { name: "Pharmacy Dashboard" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Access Log" })).toBeNull();
  });
});

describe("the queue", () => {
  it("checks somebody in, and shows how long they have waited", async () => {
    writeSession(adminSession("General Ward"));
    const asha = { id: 1, token: "T-051", name: "Asha Test", department: "OPD", doctor: "Dr. Test", wait_min: 65 };
    let queue = [asha];
    let arrivals = [{ appointment_id: 9, name: "Ravi Test", time: "16:30", doctor: "Dr. Test", department: "OPD" }];
    routes = {
      "GET /api/admin/emergency/alerts": { alerts: [] },
      "GET /api/admin/queue": () => ({ queue, arrivals }),
      "POST /api/admin/queue/check-in": () => {
        queue = [asha, { ...asha, id: 2, token: "T-009", name: "Ravi Test", wait_min: 0 }];
        arrivals = [];
        return { message: "Ravi Test is checked in with token T-009" };
      },
      "POST /api/admin/queue/1/done": () => { queue = queue.slice(1); return { message: "T-051 marked as done" }; },
    };
    open("/admin/queue");
    expect(await screen.findByText("OPD, waiting 1 h 5 min")).toBeInTheDocument();
    expect(screen.getByText("4:30 PM")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Check in: Ravi Test" }));
    expect(await screen.findByText("Ravi Test is checked in with token T-009.")).toHaveFocus();
    expect(sent.find((r) => r.key === "POST /api/admin/queue/check-in").body).toEqual({ appointment_id: 9 });
    expect(screen.getByRole("heading", { name: "Waiting now (2)" })).toBeInTheDocument();
    expect(screen.getByText("Nobody else is expected today.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mark done: Asha Test" }));
    expect(await screen.findByText("Asha Test (T-051) is marked as done.")).toBeInTheDocument();
    expect(screen.queryByText("OPD, waiting 1 h 5 min")).toBeNull();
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

describe("the footer", () => {
  it.each([
    ["/", null], ["/login", null], ["/signup", null],
    ["/doctor", doctorSession], ["/patient", { token: "t", role: "patient", user: { id: 1, name: "Asha Test" } }],
    ["/admin", adminSession("Administration")], ["/admin", adminSession("Pharmacy")],
  ])("on %s names who built this and leads to their profiles", async (path, session) => {
    if (session) writeSession(session);
    open(path);
    const footer = await screen.findByRole("contentinfo");
    expect(footer).toHaveTextContent(/Built by: Kriti.* and Ajay/);
    for (const [name, address] of [["Kriti", "kritikarunam"], ["Ajay", "ajaychakali"]]) {
      const link = within(footer).getByRole("link", { name: new RegExp(`^${name} on LinkedIn`) });
      expect(link).toHaveAttribute("href", `https://www.linkedin.com/in/${address}/`);
      expect(link).toHaveAttribute("target", "_blank");
    }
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
    expect(await screen.findByLabelText("Patient")).toHaveValue("Asha Test, age 40");
  });

  it("returns to the sign-in page after signing out", async () => {
    writeSession(doctorSession);
    open("/doctor");
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toHaveFocus();
    expect(readSession()).toBeNull();
  });
});
