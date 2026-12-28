import { expect, test } from "@playwright/test";

const PASSWORD = "mediflow-2026"; // public, see README.md

/** Signs in with a fresh browser, as another person at another desk would. */
const signIn = async (browser, username, password = PASSWORD) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  return page;
};

/** Opens a blank note: the tests run without AI, and the app has to be usable then too. */
const startNote = async (page, transcript) => {
  await page.getByLabel("Conversation transcript").fill(transcript);
  await page.getByRole("button", { name: "Draft notes" }).click();
  await expect(page.getByText("AI is unavailable")).toBeVisible();
};

test("a new patient signs up, is approved, books, is treated and sees the result", async ({ browser, page }) => {
  const username = `asha.${Date.now()}`;
  const password = "fictional-pass-1";

  await test.step("sign up, and find out that approval comes first", async () => {
    await page.goto("/");
    await page.getByRole("link", { name: "Create a patient profile" }).first().click();
    await page.getByLabel("Full name *").fill("Asha Browser-Test");
    await page.getByLabel("Username *").fill(username);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByLabel("Date of birth *").fill("1990-05-17");
    await page.getByLabel("Allergies").fill("Penicillin");
    await page.getByRole("button", { name: "Send for approval" }).click();
    await expect(page.getByRole("heading", { name: "Your profile is waiting for approval" })).toBeVisible();

    const early = await signIn(browser, username, password);
    await expect(early.getByRole("alert")).toContainText("waiting for approval");
  });

  const admin = await signIn(browser, "admin.main");
  await test.step("the admin approves", async () => {
    await admin.getByRole("link", { name: "Approvals", exact: true }).click();
    await admin.getByRole("button", { name: "Approve Asha Browser-Test" }).click();
    await expect(admin.getByText("Asha Browser-Test can sign in now.")).toBeVisible();
  });

  const patient = await signIn(browser, username, password);
  await test.step("the patient books a visit and has an empty health report", async () => {
    await patient.getByRole("link", { name: "Book a visit", exact: true }).click();
    await patient.getByLabel("Doctor").selectOption({ label: await patient.getByRole("option", { name: /Rohan/ }).innerText() });
    // Ten days ahead, so that the time of day the test runs at does not matter.
    const day = new Date(Date.now() + 10 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    await patient.getByLabel("Date").fill(day);
    await patient.getByText("10:00 AM", { exact: true }).click();
    await patient.getByRole("button", { name: "Book visit" }).click();
    await expect(patient.getByRole("status")).toContainText("at 10:00 AM with Dr. Rohan Deshmukh");

    await patient.getByRole("link", { name: "My Health Report" }).click();
    await expect(patient.getByText("None recorded.")).toHaveCount(4);
  });

  const doctor = await signIn(browser, "dr.rohan");
  await test.step("the doctor writes a note, and is stopped by the allergy", async () => {
    await doctor.getByRole("link", { name: "My Patients" }).click();
    await doctor.getByRole("link", { name: "Open record: Asha Browser-Test" }).click();
    await expect(doctor.getByRole("heading", { name: "Asha Browser-Test" })).toBeVisible();
    // The scribe is also in the menu. There the doctor types part of the name.
    await doctor.getByRole("link", { name: "AI Scribe" }).click();
    await doctor.getByRole("combobox", { name: "Patient" }).fill("ash");
    await doctor.getByRole("option", { name: /Asha Browser-Test/ }).click();
    await startNote(doctor, "Sore throat for three days.");
    await doctor.getByLabel("SOAP notes").fill("ASSESSMENT:\nTonsillitis\n\nPLAN:\nAntibiotic for five days.");
    await doctor.getByRole("button", { name: "Add medicine" }).click();
    const medicine = doctor.getByRole("group", { name: "Medicine 1" });
    await medicine.getByLabel("name").fill("Amoxicillin");
    await medicine.getByLabel("dosage").fill("500 mg");
    await expect(doctor.getByRole("alert")).toContainText("Amoxicillin is a penicillin");
    await expect(doctor.getByRole("button", { name: "Approve and save to record" })).toBeDisabled();

    await medicine.getByLabel("name").fill("Azithromycin");
    await medicine.getByLabel("frequency").fill("once daily");
    await expect(doctor.getByRole("alert")).toHaveCount(0);
    await doctor.getByRole("button", { name: "Add diagnosis" }).click();
    await doctor.getByLabel("Diagnosis", { exact: true }).fill("Tonsillitis");
    await doctor.getByRole("button", { name: "Add result" }).click();
    const result = doctor.getByRole("group", { name: "Result 1" });
    await result.getByLabel("Test").fill("Temperature");
    await result.getByLabel("value").fill("38.4");
    await result.getByLabel("unit").fill("°C");
    await doctor.getByRole("button", { name: "Approve and save to record" }).click();
    await expect(doctor.getByRole("status")).toContainText("Started Azithromycin 500 mg once daily");
  });

  await test.step("the patient sees the medicine, the diagnosis and the result", async () => {
    await patient.reload();
    await expect(patient.getByText("Azithromycin 500 mg once daily")).toBeVisible();
    await expect(patient.getByText(/^Tonsillitis/)).toBeVisible();
    await expect(patient.getByText("38.4 °C")).toBeVisible();
  });

  await test.step("Administration sees who used the record, but nothing medical", async () => {
    await admin.getByRole("link", { name: "Access Log" }).click();
    await admin.getByLabel("Search by doctor or patient").fill("asha");
    await expect(admin.getByText("Saved a note")).toBeVisible();
    await expect(admin.getByText("Opened the record")).toBeVisible();
    await expect(admin.getByRole("main")).not.toContainText("Azithromycin");
  });
});

test("today's patient checks in, is seen, and leaves the queue", async ({ browser }) => {
  const desk = await signIn(browser, "admin.ward");
  await test.step("the front desk checks the patient in", async () => {
    await desk.getByRole("link", { name: "Queue", exact: true }).click();
    await desk.getByRole("button", { name: "Check in: Lakshmi Narayanan" }).click();
    await expect(desk.getByText(/Lakshmi Narayanan is checked in with token T-\d+\./)).toBeVisible();
    await expect(desk.getByRole("heading", { name: "Waiting now (1)" })).toBeVisible();
  });

  const doctor = await signIn(browser, "dr.meera");
  await test.step("the doctor sees that the patient is waiting and writes the note", async () => {
    const visit = doctor.getByRole("listitem").filter({ hasText: "Checked in, waiting" });
    await expect(visit).toContainText("Lakshmi Narayanan");
    await visit.getByRole("link", { name: "Write note" }).click();
    await startNote(doctor, "Headache is better.");
    await expect(doctor.getByLabel(/^Visit/)).toContainText("Today, 4:30 PM");
    await doctor.getByRole("button", { name: "Add result" }).click();
    await doctor.getByLabel("Test", { exact: true }).fill("Systolic BP");
    await doctor.getByLabel("value").fill("132");
    await expect(doctor.getByLabel("unit")).toHaveValue("mmHg");
    // The blank form has only headings, and those are not a note.
    await expect(doctor.getByRole("button", { name: "Approve and save to record" })).toBeDisabled();
    await doctor.getByLabel("SOAP notes").fill("SUBJECTIVE:\nHeadache is better.\n\nPLAN:\nContinue the same medicine.");
    await doctor.getByRole("button", { name: "Approve and save to record" }).click();
    await expect(doctor.getByRole("status")).toContainText("Completed the visit");
  });

  await test.step("the new result is the last point of the chart", async () => {
    await doctor.getByRole("link", { name: "Open the record" }).click();
    const chart = doctor.getByRole("figure").filter({ hasText: "Systolic BP" });
    await expect(chart).toContainText("132 mmHg on");
    await expect(chart.locator("svg text").filter({ hasText: /^132$/ })).toBeVisible();
  });

  await test.step("nobody is waiting any more", async () => {
    await desk.reload();
    await expect(desk.getByText("Nobody is waiting.")).toBeVisible();
    await expect(desk.getByRole("button", { name: "Check in: Lakshmi Narayanan" })).toHaveCount(0);
  });
});
