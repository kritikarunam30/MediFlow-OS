import { getPatientHealthReport } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import Navbar from "../../components/Navbar.jsx";
import useLoad from "../../hooks/useLoad.js";

const Section = ({ title, items, children }) => (
  <div>
    <h4 className="text-base font-semibold text-slate-900">{title}</h4>
    {items?.length ? children : <p className="mt-2 text-sm text-slate-500">None recorded.</p>}
  </div>
);

const listClass = "mt-2 text-sm text-slate-600 list-disc list-inside";

const HealthReport = () => {
  const { data: report, error, loading, reload } = useLoad(getPatientHealthReport);

  return (
    <div className="space-y-8">
      <Navbar title="My Health Report" subtitle={report?.summary?.name ?? "Summary & Labs"} />
      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!report}>
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Patient Summary</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 text-sm text-slate-600">
              <p>Name: {report?.summary?.name}</p>
              <p>DOB: {report?.summary?.dob ?? "--"}</p>
              <p>Blood Group: {report?.summary?.blood_group ?? "--"}</p>
              <p>Allergies: {report?.summary?.allergies ?? "None recorded"}</p>
            </div>
          </div>

          <Section title="Current Medications" items={report?.current_medications}>
            <ul className={listClass}>
              {report?.current_medications.map((item, index) => <li key={index}>{item}</li>)}
            </ul>
          </Section>

          <Section title="Past Diagnoses" items={report?.past_diagnoses}>
            <ul className={listClass}>
              {report?.past_diagnoses.map((item, index) => (
                <li key={index}>{item.diagnosis}{item.date ? ` (${item.date})` : ""}</li>
              ))}
            </ul>
          </Section>

          <Section title="Recent Lab Results" items={report?.recent_lab_results}>
            <div className="mt-3 space-y-2 text-sm text-slate-600">
              {report?.recent_lab_results.map((item, index) => (
                <div key={index} className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl px-3 py-2">
                  <span>{item.test}</span>
                  <span>{item.value}</span>
                  <span className="text-right text-slate-500">{item.date}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Vaccinations" items={report?.vaccinations}>
            <ul className={listClass}>
              {report?.vaccinations.map((item, index) => <li key={index}>{item}</li>)}
            </ul>
          </Section>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 print:hidden"
          >
            Print or save as PDF
          </button>
        </div>
      </LoadState>
    </div>
  );
};

export default HealthReport;
