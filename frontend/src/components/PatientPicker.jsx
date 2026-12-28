import { useEffect, useId, useRef, useState } from "react";

import { Field, fieldClass } from "./ui.jsx";

const describe = (patient) => `${patient.name}, age ${patient.age}`;
const words = (text) => text.toLowerCase().split(/[\s,.]+/).filter(Boolean);

/** Everyone with a name that has a word starting with each typed word, so "nar lak" finds Lakshmi Narayanan. */
const find = (patients, typed) =>
  patients.filter((patient) => words(typed.split(",")[0]).every((part) => words(patient.name).some((word) => word.startsWith(part))));

/**
 * Type part of a name and pick the patient from the matches. Typing alone never changes the
 * patient, because a draft belongs to one: only a pick does.
 */
const PatientPicker = ({ patients, value, onChange, disabled }) => {
  const id = useId();
  const list = useRef(null);
  const [typed, setTyped] = useState(null); // null while nobody is typing: the field shows the picked patient
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const picked = patients.find((patient) => String(patient.id) === value);
  const matches = find(patients, typed ?? "");

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    setOpen(true);
    setActive(0);
  };

  const pick = (patient) => {
    setOpen(false);
    setTyped(null);
    if (String(patient.id) !== value) onChange(String(patient.id));
  };

  const leave = () => {
    setOpen(false);
    const exact = patients.filter((patient) => patient.name.toLowerCase() === typed?.trim().toLowerCase());
    if (picked) setTyped(null);
    else if (exact.length === 1) pick(exact[0]); // the whole name was typed, and only one patient has it
  };

  const onKeyDown = (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) show();
      else if (matches.length) setActive((active + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
    } else if (event.key === "Enter" && open && matches[active]) {
      event.preventDefault();
      pick(matches[active]);
    } else if (event.key === "Escape" && open) {
      setOpen(false);
      setTyped(null);
    }
  };

  return (
    <div className="relative max-w-md">
      <Field label="Patient">
        <input
          type="text" role="combobox" autoComplete="off" spellCheck={false} placeholder="Type a name"
          aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${id}-${matches[active].id}` : undefined}
          value={typed ?? (picked ? describe(picked) : "")}
          disabled={disabled}
          className={fieldClass}
          onChange={(event) => { setTyped(event.target.value); show(); }}
          onFocus={(event) => event.target.select()}
          onClick={(event) => { if (!open) { event.target.select(); show(); } }}
          onKeyDown={onKeyDown}
          onBlur={leave}
        />
      </Field>
      {open && (
        <div className="absolute inset-x-0 z-10 mt-1 rounded-lg border border-line-strong bg-white shadow-md">
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Patients" className="max-h-64 overflow-y-auto py-1">
            {matches.map((patient, index) => (
              <li key={patient.id} id={`${id}-${patient.id}`} role="option" aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault() /* or the field closes the list before the click */}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(patient)}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-4 px-3 text-sm md:min-h-10 ${index === active ? "bg-slate-100" : ""}`}>
                <span className="font-semibold">{patient.name}</span>
                <span className="shrink-0 text-ink-muted">Age {patient.age}</span>
              </li>
            ))}
          </ul>
          <p role="status" className={matches.length ? "sr-only" : "px-3 pb-3 pt-1 text-sm text-ink-muted"}>
            {matches.length ? `${matches.length} found` : "No patient found. Type the start of the first or last name."}
          </p>
        </div>
      )}
    </div>
  );
};

export default PatientPicker;
