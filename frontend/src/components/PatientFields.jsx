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
const PatientFields = ({ form, onChange, labelClass, inputClass }) => (
  <>
    {FIELDS.map(({ label, ...input }) => (
      <label key={input.name} className={labelClass}>
        {label}
        <input {...input} value={form[input.name]} onChange={onChange} className={inputClass} />
      </label>
    ))}
    <label className={labelClass}>
      Blood group
      <select name="blood_group" value={form.blood_group} onChange={onChange} className={inputClass}>
        <option value="">Not known</option>
        {BLOOD_GROUPS.map((group) => (
          <option key={group}>{group}</option>
        ))}
      </select>
    </label>
    <label className={`${labelClass} md:col-span-2`}>
      Address
      <textarea name="address" rows="3" maxLength={500} value={form.address} onChange={onChange} className={inputClass} />
    </label>
  </>
);

export default PatientFields;
