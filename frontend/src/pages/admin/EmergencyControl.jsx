import { useCallback, useEffect, useState } from "react";

import {
  acknowledgeEmergencyPrediction,
  errorMessage,
  getAdminEmergencyAlerts,
  getAdminEmergencyContacts,
  getAdminEmergencyIncidents,
  getAdminEmergencyPredictions,
  getAdminEmergencyProtocols,
} from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import SampleNotice from "../../components/SampleNotice.jsx";
import { Alert, Badge, Button, Card, Empty } from "../../components/ui.jsx";
import { showDates } from "../../dates.js";

const TONES = { critical: "error", high: "warning", medium: "warning", moderate: "warning", low: "neutral", stable: "success" };
const tone = (level) => TONES[level.toLowerCase()] ?? "neutral";
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1).replace("_", " ");
const STEPS_SHOWN = 3;

const Prediction = ({ item, onAcknowledge }) => {
  const latest = item.vitals_history.at(-1);
  return (
    <li className="grid gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[1fr_2fr_8rem] md:items-center">
      <div className="flex flex-wrap items-center gap-2 md:block">
        <p className="font-semibold">{item.patient_name}</p>
        <Badge tone={tone(item.risk_level)}>{item.risk_level}, {item.risk_score} of 100</Badge>
      </div>
      <div className="text-sm">
        <p>Heart rate {latest.heart_rate}, blood pressure {latest.blood_pressure_sys}/{latest.blood_pressure_dia}, SpO2 {latest.spo2}%</p>
        <p className="text-ink-muted">{item.anomaly_reason}</p>
      </div>
      {item.acknowledged ? (
        <p className="text-sm text-ink-muted">Acknowledged</p>
      ) : item.risk_level === "Critical" ? (
        <Button onClick={onAcknowledge} aria-label={`Acknowledge ${item.patient_name}`}>Acknowledge</Button>
      ) : null}
    </li>
  );
};

const ActiveAlert = ({ alert, onAcknowledge }) => (
  <li className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
    <div className="min-w-0 flex-1 basis-64">
      <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
        {alert.title} <Badge tone={tone(alert.level)}>{capital(alert.level)}</Badge>
      </h3>
      <p className="mt-1">{alert.description}</p>
      <p className="mt-1 text-sm text-ink-muted">
        {[alert.department, alert.affected_areas?.join(", "), new Date(alert.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })].filter(Boolean).join(" · ")}
      </p>
      {alert.recommended_actions?.length > 0 && (
        <>
          <p className="mt-3 text-sm font-semibold">What to do</p>
          <ul className="list-inside list-disc text-sm">{alert.recommended_actions.map((action) => <li key={action}>{action}</li>)}</ul>
        </>
      )}
    </div>
    <Button variant="secondary" onClick={onAcknowledge} aria-label={`Acknowledge ${alert.title}`}>Acknowledge</Button>
  </li>
);

const Protocol = ({ protocol, notice, onActivate }) => (
  <li className="py-4 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-base font-semibold">{protocol.name}</h3>
        <p className="text-sm text-ink-muted">Ready in {protocol.estimated_activation_time}</p>
      </div>
      <Button variant="danger" onClick={onActivate} aria-label={`Activate ${protocol.name}`}>Activate</Button>
    </div>
    {notice && <Alert tone="success" className="mt-3">{notice}</Alert>}
    <ol className="mt-2 list-inside list-decimal text-sm">{protocol.steps.slice(0, STEPS_SHOWN).map((step) => <li key={step}>{step}</li>)}</ol>
    {protocol.steps.length > STEPS_SHOWN && (
      <details className="text-sm">
        <summary className="cursor-pointer py-1 text-brand">{protocol.steps.length - STEPS_SHOWN} more steps</summary>
        <ol start={STEPS_SHOWN + 1} className="list-inside list-decimal">{protocol.steps.slice(STEPS_SHOWN).map((step) => <li key={step}>{step}</li>)}</ol>
      </details>
    )}
  </li>
);

export default function EmergencyControl() {
  const [alerts, setAlerts] = useState([]);
  const [protocols, setProtocols] = useState({});
  const [contacts, setContacts] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null); // { place, text }: shown next to the button that caused it

  const fetchEmergencyData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [alertsRes, protocolsRes, contactsRes, incidentsRes, predictionsRes] = await Promise.all([
        getAdminEmergencyAlerts(),
        getAdminEmergencyProtocols(),
        getAdminEmergencyContacts(),
        getAdminEmergencyIncidents(),
        getAdminEmergencyPredictions(),
      ]);
      setAlerts(alertsRes.data.alerts || []);
      setProtocols(protocolsRes.data.protocols || {});
      setContacts(contactsRes.data.contacts || []);
      setIncidents(incidentsRes.data.incidents || []);
      setPredictions(predictionsRes.data.predictions || []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEmergencyData();
  }, [fetchEmergencyData]);

  const handleAcknowledgePrediction = async (patientId) => {
    try {
      await acknowledgeEmergencyPrediction(patientId);
      setPredictions(prev => prev.map(p => p.patient_id === patientId ? { ...p, acknowledged: true } : p));
    } catch (err) {
      setNotice({ place: "vitals", text: errorMessage(err) });
    }
  };

  const activateProtocol = (key) =>
    setNotice({ place: key, text: `${protocols[key].name}: demonstration only. No staff or services were contacted.` });

  const activeAlerts = alerts.filter((alert) => alert.status === "active");

  return (
    <div className="space-y-6">
      <PageHeader title="Emergency Control" subtitle="Alerts first, then patients at risk and the protocols." />
      <SampleNotice>
        Everything on this page is sample data. Vitals are generated and scored by fixed rules, and nobody is contacted.
      </SampleNotice>

      <LoadState loading={loading} error={error} onRetry={fetchEmergencyData} hasData={!loading && !error}>
        <Card title={`Active alerts (${activeAlerts.length})`}>
          {activeAlerts.length === 0 && <Empty>No active alerts.</Empty>}
          <ul className="divide-y divide-line">
            {activeAlerts.map((alert) => (
              <ActiveAlert key={alert.id} alert={alert} onAcknowledge={() => setAlerts(alerts.filter((other) => other.id !== alert.id))} />
            ))}
          </ul>
        </Card>

        <Card title="Patients at risk (simulated vitals)">
          {notice?.place === "vitals" && <Alert tone="error" className="mb-4">{notice.text}</Alert>}
          <ul className="divide-y divide-line">
            {[...predictions].sort((a, b) => b.risk_score - a.risk_score).map((item) => (
              <Prediction key={item.patient_id} item={item} onAcknowledge={() => handleAcknowledgePrediction(item.patient_id)} />
            ))}
          </ul>
        </Card>

        <Card title="Protocols">
          <ul className="divide-y divide-line">
            {Object.entries(protocols).map(([key, protocol]) => (
              <Protocol key={key} protocol={protocol} notice={notice?.place === key ? notice.text : null} onActivate={() => activateProtocol(key)} />
            ))}
          </ul>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <Card title="Contacts">
            <ul className="divide-y divide-line">
              {contacts.map((contact) => (
                <li key={contact.name} className="py-3 first:pt-0 last:pb-0">
                  <p className="font-semibold">{contact.name}</p>
                  <p className="text-sm text-ink-muted">{contact.role}, available {contact.availability}</p>
                  <p className="text-sm">{contact.phone} · {contact.email}</p>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Recent incidents">
            {incidents.length === 0 && <Empty>No recent incidents.</Empty>}
            <ul className="divide-y divide-line">
              {incidents.map((incident) => (
                <li key={incident.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{capital(incident.type)}</span>
                    <Badge tone={incident.severity === "high" ? "error" : "warning"}>{capital(incident.severity)}</Badge>
                  </p>
                  <p className="text-sm">{incident.description}</p>
                  <p className="text-sm text-ink-muted">
                    {showDates(incident.date)}, {incident.patients_affected} {incident.patients_affected === 1 ? "patient" : "patients"} affected, {incident.status}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </LoadState>
    </div>
  );
}
