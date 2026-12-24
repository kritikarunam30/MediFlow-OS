import { ArrowLeft } from "lucide-react";
import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";

import { getPatientRecord } from "../../api/index.js";
import AssistantPanel from "../../components/AssistantPanel.jsx";
import FollowUpPanel from "../../components/FollowUpPanel.jsx";
import LoadState from "../../components/LoadState.jsx";
import Navbar from "../../components/Navbar.jsx";
import { showDates, showTime } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

// The scroll margin keeps a linked item clear of the demo label at the top.
const ITEM = "scroll-mt-24 rounded-xl p-3 target:bg-amber-100 target:ring-2 target:ring-amber-400";

const Card = ({ title, items, empty, children }) => (
  <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
    <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
    {items.length === 0 ? (
      <p className="mt-3 text-sm text-slate-500">{empty}</p>
    ) : (
      <ul className="mt-3 space-y-1 text-sm text-slate-700">{items.map(children)}</ul>
    )}
  </section>
);

const Row = ({ id, main, detail }) => (
  <li id={id} className={`${ITEM} flex flex-wrap justify-between gap-x-4`}>
    <span className="font-medium text-slate-900">{main}</span>
    <span className="text-slate-600">{detail}</span>
  </li>
);

const PatientRecord = () => {
  const { patientId } = useParams();
  const { data, error, loading, reload } = useLoad(useCallback(() => getPatientRecord(patientId), [patientId]));

  return (
    <div className="space-y-6">
      <Navbar title={data?.patient.name ?? "Patient"} subtitle="Patient record" />
      <Link to="/doctor/patients" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        My patients
      </Link>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data}>
        {data && (
          <div className="space-y-6">
            <dl id={data.patient.id} className={`${ITEM} grid grid-cols-2 gap-4 border border-slate-200 bg-white text-sm sm:grid-cols-3 sm:p-6`}>
              {[["Age", data.patient.age], ["Blood group", data.patient.blood_group], ["Allergies", data.patient.allergies ?? "None recorded"]].map(([term, value]) => (
                <div key={term}>
                  <dt className="text-slate-500">{term}</dt>
                  <dd className="font-semibold text-slate-900">{value ?? "Not recorded"}</dd>
                </div>
              ))}
            </dl>

            <AssistantPanel key={patientId} patientId={patientId} />
            <FollowUpPanel key={`follow-up-${patientId}`} patientId={patientId} onChange={reload} />

            {data.changes && (
              <Card
                title={`Changed between the last two visits (${showDates(data.changes.from)} and ${showDates(data.changes.to)})`}
                items={data.changes.items}
                empty="No change in test results, medicines or diagnoses."
              >
                {(item, index) => <li key={index} className="px-3 py-1">{showDates(item.text)}</li>}
              </Card>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card title="Medicines" items={data.medications} empty="None recorded.">
                {(item) => (
                  <Row key={item.id} id={item.id} main={`${item.name} ${item.dosage ?? ""}`}
                    detail={showDates(item.active ? `Current, since ${item.started}` : `${item.started} to ${item.ended}`)} />
                )}
              </Card>
              <Card title="Diagnoses" items={data.diagnoses} empty="None recorded.">
                {(item) => <Row key={item.id} id={item.id} main={item.name} detail={showDates(item.date)} />}
              </Card>
              <Card title="Test results" items={data.labs} empty="None recorded.">
                {(item) => <Row key={item.id} id={item.id} main={`${item.name}: ${item.value} ${item.unit ?? ""}`} detail={showDates(item.date)} />}
              </Card>
              <div className="space-y-6">
                <Card title="Upcoming appointments" items={data.upcoming} empty="None booked with you.">
                  {(item) => <Row key={item.id} id={item.id} main={showDates(item.date)} detail={item.reason} />}
                </Card>
                <Card title="Vaccinations" items={data.vaccinations} empty="None recorded.">
                  {(item) => <Row key={item.id} id={item.id} main={item.name} detail={showDates(item.date)} />}
                </Card>
              </div>
            </div>

            {data.follow_ups.length > 0 && (
              <Card title="Approved follow-ups" items={data.follow_ups}>
                {(item) => (
                  <li key={item.id} id={item.id} className={ITEM}>
                    <h4 className="font-semibold text-slate-900">{showTime(item.date)}</h4>
                    <p className="text-xs font-semibold text-amber-800">{item.delivery}</p>
                    <p className="mt-1 whitespace-pre-line break-words">{item.text}</p>
                  </li>
                )}
              </Card>
            )}

            <Card title="Your visit notes" items={data.visits} empty="No visits with you yet.">
              {(item) => (
                <li key={item.id} id={item.id} className={`${ITEM} border-t border-slate-100`}>
                  <h4 className="font-semibold text-slate-900">{showDates(item.date)}</h4>
                  <p className="mt-1 whitespace-pre-line break-words">{item.notes}</p>
                </li>
              )}
            </Card>
          </div>
        )}
      </LoadState>
    </div>
  );
};

export default PatientRecord;
