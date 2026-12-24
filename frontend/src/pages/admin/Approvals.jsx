import { useState } from "react";

import { approveSignup, declineSignup, errorMessage, getSignups } from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Alert, Button, Card, ConfirmButton } from "../../components/ui.jsx";
import { dateKey, showDates, showDay } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const Approvals = () => {
  const { data, error, loading, reload } = useLoad(getSignups);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { tone, text }

  const decide = async (request) => {
    setBusy(true);
    setResult(null);
    try {
      const { data: answer } = await request();
      setResult({ tone: "success", text: `${answer.message}.` });
    } catch (err) {
      setResult({ tone: "error", text: errorMessage(err) });
    }
    await reload(); // also after an error: another admin may have decided first
    setBusy(false);
  };

  const people = data?.signups ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Approvals" subtitle="Patients who signed up. They cannot sign in until you approve them." />
      {result && <Alert key={result.text} tone={result.tone} focus>{result.text}</Alert>}
      <Card className="!py-2">
        <LoadState loading={loading} error={error} onRetry={reload} hasData={!!data} empty={!!data && people.length === 0} emptyText="Nobody is waiting for approval.">
          <ul className="divide-y divide-line">
            {people.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
                <div className="min-w-0">
                  <h2 className="break-words font-semibold">{person.name}</h2>
                  <p className="text-sm text-ink-muted">Born {showDates(person.date_of_birth)} · Username {person.username}</p>
                  <p className="break-words text-sm text-ink-muted">
                    {[person.phone, person.email].filter(Boolean).join(" · ") || "No phone or email given"} · Signed up{" "}
                    {showDay(dateKey(new Date(person.requested_at))).replace("Today", "today")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => decide(() => approveSignup(person.id))} aria-label={`Approve ${person.name}`}>Approve</Button>
                  <ConfirmButton disabled={busy} question={`Delete the profile of ${person.name}?`} confirmLabel="Yes, decline" keepLabel="Keep it"
                    onConfirm={() => decide(() => declineSignup(person.id))}>
                    Decline{" "}<span className="sr-only">{person.name}</span>
                  </ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
        </LoadState>
      </Card>
    </div>
  );
};

export default Approvals;
