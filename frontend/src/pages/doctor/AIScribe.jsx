import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  errorMessage,
  getDoctorPatients,
  postDoctorScribe,
  readSession,
  saveConsultation,
  scribeSocketUrl,
} from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import NoteDraft from "../../components/NoteDraft.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import PatientPicker from "../../components/PatientPicker.jsx";
import { Alert, Button, Card, Choice, Field, fieldClass, linkClass } from "../../components/ui.jsx";
import { showDates } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";

const MODES = [
  { id: "text", label: "Text" },
  { id: "record", label: "Record" },
];

const formatTime = (seconds) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

const AIScribe = () => {
  const { data, error: loadError, loading, reload } = useLoad(getDoctorPatients);
  const patients = data?.patients ?? [];

  // "Write a note" on a patient's record opens this page with the patient already chosen.
  const [search] = useSearchParams();
  const [chosen, setPatientId] = useState(search.get("patient") ?? "");
  const patient = patients.find((person) => String(person.id) === chosen);
  const patientId = patient ? chosen : "";
  const [mode, setMode] = useState("text");
  const [transcript, setTranscript] = useState("");
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(null); // what is running, as shown to the doctor
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null); // { message, changes }
  const [recording, setRecording] = useState("idle"); // idle | recording | paused
  const [seconds, setSeconds] = useState(0);

  const recorderRef = useRef(null);
  const socketRef = useRef(null);

  useEffect(() => {
    if (recording !== "recording") return undefined;
    const timer = setInterval(() => setSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  // Leaving the page discards a recording and releases the microphone.
  useEffect(
    () => () => {
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.stream.getTracks().forEach((track) => track.stop());
      }
      socketRef.current?.close();
    },
    []
  );

  const reset = () => {
    setTranscript("");
    setDraft(null);
    setError(null);
  };

  const showDraft = (result) => {
    setTranscript(result.transcript);
    setDraft((prev) => ({
      id: (prev?.id ?? 0) + 1, // a new draft starts a new form
      mode: result.mode,
      notes: result.notes,
      medications: result.medications,
      diagnoses: result.entities?.diagnoses,
    }));
  };

  const run = async (label, action) => {
    setBusy(label);
    setError(null);
    setSaved(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const generate = (text) =>
    run("Drafting notes…", async () => showDraft((await postDoctorScribe(Number(patientId), text)).data));

  const sendRecording = (blob) => {
    setBusy("Transcribing…");
    const socket = new WebSocket(scribeSocketUrl());
    socketRef.current = socket;
    let finished = false;
    const finish = (message) => {
      if (finished) return;
      finished = true;
      setBusy(null);
      if (message) setError(message);
    };

    socket.onopen = () => socket.send(JSON.stringify({ token: readSession()?.token }));
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type === "ready") {
        socket.send(blob);
        socket.send(JSON.stringify({ command: "stop" }));
      } else if (message.type === "transcript_final") {
        finish();
        setTranscript(message.transcript);
        generate(message.transcript);
      } else if (message.type === "error") {
        finish(message.message);
      }
    };
    socket.onclose = () => finish("The connection closed before the transcript was ready. Please try again.");
  };

  const startRecording = async () => {
    setError(null);
    setSaved(null);
    setDraft(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      const chunks = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        sendRecording(new Blob(chunks, { type: "audio/webm" }));
      };
      recorder.start(1000);
      recorderRef.current = recorder;
      setSeconds(0);
      setRecording("recording");
    } catch {
      setError("Could not use the microphone. Allow access in your browser, or type the transcript.");
    }
  };

  const togglePause = () => {
    if (recording === "recording") {
      recorderRef.current?.pause();
      setRecording("paused");
    } else {
      recorderRef.current?.resume();
      setRecording("recording");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording("idle");
  };

  const handleSave = (approved) =>
    run("Saving…", async () => {
      const response = await saveConsultation({ patient_id: Number(patientId), transcript, ...approved });
      reset();
      setSaved(response.data);
      reload(); // the open visits and the medicines taken now have changed
    });

  const locked = !!busy || recording !== "idle";

  return (
    <div className="space-y-6">
      <PageHeader title="AI Scribe" subtitle="Turns a consultation into draft notes. Nothing is saved until you approve it." />
      <LoadState
        loading={loading}
        error={loadError}
        onRetry={reload}
        hasData={!!data}
        empty={!!data && patients.length === 0}
        emptyText="You have no patients yet. The scribe needs a patient to attach notes to."
      >
        <Card className="space-y-5">
          <PatientPicker
            patients={patients}
            value={patientId}
            disabled={locked}
            onChange={(id) => {
              // The text and the draft belong to one patient, so another patient starts empty.
              if (patientId) reset();
              setPatientId(id);
              setSaved(null);
            }}
          />

          <Choice label="Input method" options={MODES} value={mode} onChange={setMode} disabled={locked} />

          {mode === "record" && (
            <div className="flex flex-wrap items-center gap-3">
              {recording === "idle" ? (
                <Button disabled={!patientId || locked} onClick={startRecording}>Start recording</Button>
              ) : (
                <>
                  <Button onClick={stopRecording}>Stop and transcribe</Button>
                  <Button variant="secondary" onClick={togglePause}>{recording === "paused" ? "Resume" : "Pause"}</Button>
                  <span className="font-semibold tabular-nums">{recording === "paused" ? "Paused" : "Recording"} {formatTime(seconds)}</span>
                </>
              )}
              <p className="w-full text-sm text-ink-muted">The transcript appears after you stop recording.</p>
            </div>
          )}

          {(mode === "text" || transcript) && (
            <Field label="Conversation transcript">
              <textarea
                className={`${fieldClass} min-h-40`}
                value={transcript}
                maxLength={20000}
                disabled={locked}
                onChange={(event) => setTranscript(event.target.value)}
                placeholder="Paste or type a made-up consultation"
              />
            </Field>
          )}
          {(mode === "text" || transcript) && (
            <Button onClick={() => generate(transcript)} disabled={locked || !patientId || !transcript.trim()}>Draft notes</Button>
          )}
          {!patientId && <p className="text-sm text-ink-muted">Type the patient’s name above and choose them first.</p>}

          {busy && <p role="status" className="text-sm text-ink-muted">{busy}</p>}
          {error && !draft && <Alert tone="error">{error}</Alert>}
          {saved && (
            <Alert tone="success" focus>
              <p className="font-semibold">{saved.message}</p>
              {saved.changes?.length > 0 && <ul className="mt-1 list-disc pl-5">{saved.changes.map((change) => <li key={change}>{showDates(change)}</li>)}</ul>}
              {patientId && <Link to={`/doctor/patients/${patientId}`} className={`mt-2 inline-block ${linkClass}`}>Open the record</Link>}
            </Alert>
          )}
        </Card>

        {draft && (
          <NoteDraft key={draft.id} draft={draft} patient={patient} visitId={search.get("visit")} locked={locked} error={error}
            onSave={handleSave} onDiscard={reset} />
        )}
      </LoadState>
    </div>
  );
};

export default AIScribe;
