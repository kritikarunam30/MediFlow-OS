import { Field, fieldClass } from "./ui.jsx";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export const emptyPatient = {
  name: "",
  username: "",
  password: "",
  date_of_birth: "",
  blood_group: "",
  allergies: "",
  phone: "",
  email: "",
  address: "",
};

const FIELDS = [
  { name: "name", label: "Full name", required: true, maxLength: 120 },
  { name: "username", label: "Username", required: true, minLength: 3, maxLength: 120, autoComplete: "username", autoCapitalize: "none" },
  { name: "password", label: "Password (8 or more characters)", type: "password", required: true, minLength: 8, maxLength: 128, autoComplete: "new-password" },
  { name: "date_of_birth", label: "Date of birth", type: "date", required: true },
  { name: "phone", label: "Phone", type: "tel", maxLength: 20 },
  { name: "email", label: "Email", type: "email", maxLength: 200 },
  { name: "allergies", label: "Allergies", placeholder: "None", maxLength: 500 },
];

/** Patient form fields, shared by public sign-up and the Administration screen. */
const PatientFields = ({ form, onChange }) => (
  <>
    <p className="text-sm text-ink-muted md:col-span-2">Fields marked * are needed.</p>
    {FIELDS.map(({ label, ...input }) => (
      <Field key={input.name} label={input.required ? `${label} *` : label}>
        <input {...input} value={form[input.name]} onChange={onChange} className={fieldClass} />
      </Field>
    ))}
    <Field label="Blood group">
      <select name="blood_group" value={form.blood_group} onChange={onChange} className={fieldClass}>
        <option value="">Not known</option>
        {BLOOD_GROUPS.map((group) => (
          <option key={group}>{group}</option>
        ))}
      </select>
    </Field>
    <Field label="Address" className="md:col-span-2">
      <textarea name="address" rows="3" maxLength={500} value={form.address} onChange={onChange} className={fieldClass} />
    </Field>
  </>
);

export default PatientFields;
