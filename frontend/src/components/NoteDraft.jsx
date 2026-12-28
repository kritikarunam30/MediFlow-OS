import { useEffect, useId, useState } from "react";

import { checkMedicines } from "../api/index.js";
import { showClock, showDay } from "../dates.js";
import { Alert, Button, Card, Empty, Field, fieldClass } from "./ui.jsx";

const MEDICINE_FIELDS = [{ name: "name" }, { name: "dosage" }, { name: "frequency" }, { name: "duration" }];
const DIAGNOSIS_FIELDS = [{ name: "name", label: "Diagnosis", maxLength: 200 }];

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const filled = (rows) => rows.filter((row) => row.name?.trim());
/** The blank form already holds the four headings, so they do not count as a note. The server checks this too. */
const isBlank = (notes) => !/[\p{L}\p{N}]/u.test(notes.replace(/\b(subjective|objective|assessment|plan)\s*:/gi, ""));
const showVisit = (visit) => `${showDay(visit.date)}, ${showClock(visit.time)}`;

/**
 * Warnings for medicines that clash with an allergy on file, as { name: text }. They arrive while the
 * doctor writes. The server checks again when the note is saved, so a failed check here blocks nothing.
 */
const useAllergyWarnings = (patientId, rows) => {
  const [warnings, setWarnings] = useState({});
  const names = [...new Set(filled(rows).map((row) => row.name.trim()))].join("\n");
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const found = names ? (await checkMedicines(patientId, names.split("\n"))).data.warnings : [];
        if (current) setWarnings(Object.fromEntries(found.map(({ name, text }) => [name, text])));
      } catch {
        if (current) setWarnings({});
      }
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [patientId, names]);
  return (row) => warnings[row.name?.trim()];
};

/** Lines the doctor can add, change and remove. `below` adds something under a line. */
const Rows = ({ item, fields, columns, rows, onChange, addLabel, below }) => (
  <>
    {rows.length > 0 && (
      <div className="mt-2 divide-y divide-line">
        {rows.map((row, index) => (
          <div key={index} role="group" aria-label={`${item} ${index + 1}`} className={`grid gap-3 py-3 sm:grid-cols-2 xl:items-end ${columns}`}>
            {fields.map(({ name, label = name, ...input }) => (
              <Field key={name} label={<span className="capitalize">{label}</span>}>
                <input {...input} value={row[name] ?? ""} className={fieldClass}
                  onChange={(event) => onChange(rows.map((other, i) => (i === index ? { ...other, [name]: event.target.value } : other)))} />
              </Field>
            ))}
            <Button variant="secondary" aria-label={`Remove ${item.toLowerCase()} ${index + 1}`} onClick={() => onChange(rows.filter((_, i) => i !== index))}>
              Remove
            </Button>
            {below?.(row, (values) => onChange(rows.map((other, i) => (i === index ? { ...other, ...values } : other))))}
          </div>
        ))}
      </div>
    )}
    <Button variant="secondary" className="mt-3" onClick={() => onChange([...rows, { name: "" }])}>{addLabel}</Button>
  </>
);

const Part = ({ title, hint, children }) => (
  <div className="border-t border-line pt-5">
    <h3 className="font-semibold">{title}</h3>
    {hint && <p className="text-sm text-ink-muted">{hint}</p>}
    {children}
  </div>
);

/**
 * A drafted note and everything that will change in the record with it. The doctor corrects it here,
 * and `onSave` gets the approved version.
 */
const NoteDraft = ({ draft, patient, visitId, locked, error, onSave, onDiscard }) => {
  const visits = patient.open_visits ?? [];
  const current = patient.current_medications ?? [];
  const tests = patient.tests ?? [];

  const [notes, setNotes] = useState(draft.notes);
  const [visit, setVisit] = useState(String((visits.find((item) => String(item.id) === visitId) ?? visits[0])?.id ?? ""));
  const [medicines, setMedicines] = useState(draft.medications);
  const [stopped, setStopped] = useState([]);
  const [diagnoses, setDiagnoses] = useState([]);
  const [results, setResults] = useState([]);
  const testList = useId();
  const warningFor = useAllergyWarnings(patient.id, medicines);
  const unexplained = filled(medicines).filter((row) => warningFor(row) && !row.allergy_reason?.trim());

  // Only offered, never added by itself: the conversation may mention something that is just suspected.
  const mentioned = [...new Set(draft.diagnoses)].filter(
    (name) => typeof name === "string" && name.trim() && ![...(patient.existing_conditions ?? []), ...diagnoses.map((row) => row.name)].some((known) => same(known, name))
  );

  const changeResults = (rows) =>
    setResults(rows.map((row) => ({ ...row, unit: row.unit ?? tests.find((test) => same(test.name, row.name))?.unit ?? undefined })));

  const save = () =>
    onSave({
      soap_notes: notes,
      appointment_id: visit ? Number(visit) : null,
      medications: filled(medicines).map(({ name, dosage, frequency, duration, instructions, allergy_reason }) => ({
        name, dosage, frequency, duration, instructions, allergy_reason,
      })),
      stopped_medications: stopped,
      diagnoses: filled(diagnoses).map((row) => row.name),
      results: filled(results).map(({ name, value, unit }) => ({ name, value: value ?? "", unit })),
    });

  return (
    <Card title="Draft to check" className="space-y-5">
      <Alert tone={draft.mode === "ai" ? "neutral" : "warning"}>
        {draft.mode === "ai"
          ? "Drafted by AI and may contain mistakes. Check it against the consultation before saving."
          : "AI is unavailable, so this is a blank template. Nothing here was generated."}
      </Alert>

      {visits.length > 0 && (
        <Field label="Visit" className="max-w-md">
          <select value={visit} onChange={(event) => setVisit(event.target.value)} className={fieldClass}>
            {visits.map((item) => <option key={item.id} value={item.id}>{showVisit(item)}</option>)}
            <option value="">No visit, only a note</option>
          </select>
          {visit && <span className="mt-1 block font-normal text-ink-muted">Saving the note completes this visit.</span>}
        </Field>
      )}

      <Field label="SOAP notes">
        <textarea className={`${fieldClass} min-h-64`} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>

      <Part title="Medicines prescribed" hint="These join the patient's medicine list. A new dose replaces the old one.">
        {medicines.length === 0 && draft.mode === "ai" && <Empty>None found in the transcript.</Empty>}
        <Rows item="Medicine" fields={MEDICINE_FIELDS} columns="xl:grid-cols-[repeat(4,1fr)_auto]" rows={medicines} onChange={setMedicines} addLabel="Add medicine"
          below={(row, change) => warningFor(row) && (
            <Alert tone="error" className="sm:col-span-full">
              <p><strong>Allergy warning.</strong> {warningFor(row)}</p>
              <Field label="Reason to prescribe it anyway" className="mt-2 text-ink">
                <input value={row.allergy_reason ?? ""} maxLength={500} onChange={(event) => change({ allergy_reason: event.target.value })} className={fieldClass} />
              </Field>
            </Alert>
          )} />
        <p className="mt-3 text-sm text-ink-muted">
          Allergies on file: {patient.allergies || "None"}. Names are compared with a short list of medicine families, so this does not replace your own check.
        </p>
      </Part>

      {current.length > 0 && (
        <Part title="Medicines taken now" hint="Tick the ones the patient should stop.">
          <ul className="mt-2">
            {current.map((medicine) => (
              <li key={medicine.id}>
                <label className="inline-flex min-h-11 items-center gap-3 text-sm md:min-h-9">
                  <input type="checkbox" checked={stopped.includes(medicine.id)} className="h-5 w-5 accent-brand"
                    onChange={(event) => setStopped(event.target.checked ? [...stopped, medicine.id] : stopped.filter((id) => id !== medicine.id))} />
                  <span>Stop {[medicine.name, medicine.dosage].filter(Boolean).join(" ")}</span>
                </label>
              </li>
            ))}
          </ul>
        </Part>
      )}

      <Part title="New diagnoses" hint={`On file: ${patient.existing_conditions?.join(", ") || "none"}.`}>
        {mentioned.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span>Mentioned in the conversation:</span>
            {mentioned.map((name) => (
              <Button key={name} variant="secondary" onClick={() => setDiagnoses([...diagnoses, { name }])}>Add {name}</Button>
            ))}
          </div>
        )}
        <Rows item="Diagnosis" fields={DIAGNOSIS_FIELDS} columns="xl:grid-cols-[1fr_auto]" rows={diagnoses} onChange={setDiagnoses} addLabel="Add diagnosis" />
      </Part>

      <Part title="Test results and measurements" hint="For example a blood pressure taken during the visit.">
        <datalist id={testList}>{tests.map((test) => <option key={`${test.name} ${test.unit}`} value={test.name} />)}</datalist>
        <Rows item="Result" columns="xl:grid-cols-[2fr_1fr_1fr_auto]" rows={results} onChange={changeResults} addLabel="Add result"
          fields={[{ name: "name", label: "Test", list: testList, maxLength: 100 }, { name: "value", maxLength: 40 }, { name: "unit", maxLength: 20 }]} />
      </Part>

      {error && <Alert tone="error" focus>{error}</Alert>}
      <div className="flex flex-wrap gap-3 border-t border-line pt-5">
        <Button disabled={locked || isBlank(notes) || unexplained.length > 0} onClick={save}>Approve and save to record</Button>
        <Button variant="secondary" disabled={locked} onClick={onDiscard}>Discard</Button>
        {isBlank(notes) && <p className="w-full text-sm font-semibold text-red-800">To save, write something in the SOAP notes.</p>}
        {unexplained.length > 0 && (
          <p className="w-full text-sm font-semibold text-red-800">
            To save, give a reason for {unexplained.map((row) => row.name.trim()).join(" and ")}, or remove it.
          </p>
        )}
      </div>
    </Card>
  );
};

export default NoteDraft;
