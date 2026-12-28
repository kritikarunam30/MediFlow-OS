import { Printer } from "lucide-react";

import { getPatientHealthReport } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import ResultTrends from "../../components/ResultTrends.jsx";
import { Button, Card, Empty } from "../../components/ui.jsx";
import { showDates } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const Section = ({ title, items, children }) => (
  <Card title={title}>
    {items.length ? <ul className="divide-y divide-line">{items.map((item, index) => <li key={index} className="py-2">{children(item)}</li>)}</ul> : <Empty>None recorded.</Empty>}
  </Card>
);

const HealthReport = () => {
  const { data: report, error, loading, reload } = useLoad(getPatientHealthReport);

  return (
    <div className="space-y-6">
      <PageHeader title="My Health Report" subtitle={report?.summary.name}>
        {report && (
          <Button variant="secondary" onClick={() => window.print()} className="print:hidden">
            <Printer aria-hidden="true" className="h-4 w-4" />
            Print or save as PDF
          </Button>
        )}
      </PageHeader>
      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!report}>
        {report && (
          <div className="space-y-6">
            <Card title="Summary">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {[["Date of birth", showDates(report.summary.dob)], ["Blood group", report.summary.blood_group], ["Allergies", report.summary.allergies || "None recorded"]].map(([term, value]) => (
                  <div key={term}>
                    <dt className="text-sm text-ink-muted">{term}</dt>
                    <dd className="font-semibold">{value || "Not recorded"}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <ResultTrends results={report.lab_results} />
            <div className="grid gap-6 lg:grid-cols-2">
              <Section title="Medicines you take now" items={report.current_medications}>{(item) => showDates(item)}</Section>
              <Section title="Diagnoses" items={report.past_diagnoses}>
                {(item) => <>{item.diagnosis}{item.date && <span className="text-sm text-ink-muted">, diagnosed {showDates(item.date)}</span>}</>}
              </Section>
              <Section title="Test results" items={report.lab_results}>
                {(item) => (
                  <span className="flex flex-wrap justify-between gap-x-4">
                    <span>{item.name}: <span className="font-semibold">{[item.value, item.unit].filter(Boolean).join(" ")}</span></span>
                    <span className="text-sm text-ink-muted">{showDates(item.date)}</span>
                  </span>
                )}
              </Section>
              <Section title="Vaccinations" items={report.vaccinations}>{(item) => showDates(item)}</Section>
            </div>
          </div>
        )}
      </LoadState>
    </div>
  );
};

export default HealthReport;
