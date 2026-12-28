import { ArrowLeft } from "lucide-react";
import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";

import { getPatientRecord } from "../../api/index.js";
import AssistantPanel from "../../components/AssistantPanel.jsx";
import FollowUpPanel from "../../components/FollowUpPanel.jsx";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import ResultTrends from "../../components/ResultTrends.jsx";
import { buttonClass, Card, Empty, linkClass } from "../../components/ui.jsx";
import { showDates, showTime } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const ITEM = "scroll-mt-6 rounded-lg px-2 py-2 target:bg-amber-100 target:ring-2 target:ring-amber-500";

const List = ({ title, items, empty, children }) => (
  <Card title={title}>{items.length === 0 ? <Empty>{empty}</Empty> : <ul className="-mx-2 space-y-1">{items.map(children)}</ul>}</Card>
);

const Row = ({ id, main, detail }) => (
  <li id={id} className={`${ITEM} flex flex-wrap justify-between gap-x-4`}>
    <span className="font-semibold">{main}</span>
    <span className="text-ink-muted">{detail}</span>
  </li>
);

const PatientRecord = () => {
  const { patientId } = useParams();
  const { data, error, loading, reload } = useLoad(useCallback(() => getPatientRecord(patientId), [patientId]));

  return (
    <div className="space-y-6">
      <Link to="/doctor/patients" className={`inline-flex min-h-8 items-center gap-1 text-sm ${linkClass}`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        My patients
      </Link>
      <PageHeader title={data?.patient.name ?? "Patient record"}>
        {data && <Link to={`/doctor/ai-scribe?patient=${patientId}`} className={buttonClass()}>Write a note</Link>}
      </PageHeader>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
        {data && (
          <div className="space-y-6">
            <dl id={data.patient.id} className={`${ITEM} grid grid-cols-2 gap-4 border border-line bg-white !p-4 sm:grid-cols-3 sm:!p-6`}>
              {[["Age", data.patient.age], ["Blood group", data.patient.blood_group], ["Allergies", data.patient.allergies ?? "None recorded"]].map(([term, value]) => (
                <div key={term}>
                  <dt className="text-sm text-ink-muted">{term}</dt>
                  <dd className="font-semibold">{value ?? "Not recorded"}</dd>
                </div>
              ))}
            </dl>

            <AssistantPanel key={patientId} patientId={patientId} />
            <FollowUpPanel key={`follow-up-${patientId}`} patientId={patientId} onChange={reload} />

            {data.changes && (
              <List
                title={`Changed between the last two visits (${showDates(data.changes.from)} and ${showDates(data.changes.to)})`}
                items={data.changes.items}
                empty="No change in test results, medicines or diagnoses."
              >
                {(item, index) => <li key={index} className="px-3 py-1">{showDates(item.text)}</li>}
              </List>
            )}

            <ResultTrends results={data.labs} />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <List title="Medicines" items={data.medications} empty="None recorded.">
                {(item) => (
                  <Row key={item.id} id={item.id} main={`${item.name} ${item.dosage ?? ""}`}
                    detail={showDates(item.active ? `Current, since ${item.started}` : `${item.started} to ${item.ended}`)} />
                )}
              </List>
              <List title="Diagnoses" items={data.diagnoses} empty="None recorded.">
                {(item) => <Row key={item.id} id={item.id} main={item.name} detail={showDates(item.date)} />}
              </List>
              <List title="Test results" items={data.labs} empty="None recorded.">
                {(item) => <Row key={item.id} id={item.id} main={`${item.name}: ${item.value} ${item.unit ?? ""}`} detail={showDates(item.date)} />}
              </List>
              <div className="space-y-6">
                <List title="Upcoming appointments" items={data.upcoming} empty="None booked with you.">
                  {(item) => <Row key={item.id} id={item.id} main={showDates(item.date)} detail={item.reason} />}
                </List>
                <List title="Vaccinations" items={data.vaccinations} empty="None recorded.">
                  {(item) => <Row key={item.id} id={item.id} main={item.name} detail={showDates(item.date)} />}
                </List>
              </div>
            </div>

            {data.follow_ups.length > 0 && (
              <List title="Approved follow-ups" items={data.follow_ups}>
                {(item) => (
                  <li key={item.id} id={item.id} className={ITEM}>
                    <h3 className="font-semibold">{showTime(item.date)}</h3>
                    <p className="text-sm font-semibold text-amber-800">{item.delivery}</p>
                    <p className="mt-1 whitespace-pre-line break-words">{item.text}</p>
                  </li>
                )}
              </List>
            )}

            <List title="Your visit notes" items={data.visits} empty="No visits with you yet.">
              {(item) => (
                <li key={item.id} id={item.id} className={ITEM}>
                  <h3 className="font-semibold">{showDates(item.date)}</h3>
                  <p className="mt-1 whitespace-pre-line break-words">{item.notes}</p>
                </li>
              )}
            </List>
          </div>
        )}
      </LoadState>
    </div>
  );
};

export default PatientRecord;
