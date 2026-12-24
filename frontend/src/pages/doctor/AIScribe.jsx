import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import {
  errorMessage,
  getDoctorPatients,
  postDoctorScribe,
  postDoctorScribeAudio,
  readSession,
  saveConsultation,
  scribeSocketUrl,
} from "../../api/index.js";
import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Alert, Button, Card, Choice, Empty, Field, fieldClass } from "../../components/ui.jsx";
import useLoad from "../../hooks/useLoad.js";

const MODES = [
  { id: "text", label: "Text" },
  { id: "record", label: "Record" },
  { id: "upload", label: "Upload audio" },
];
const MED_FIELDS = ["name", "dosage", "frequency", "duration"];
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // the same limit as the server

const formatTime = (seconds) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

const AIScribe = () => {
  const { data, error: loadError, loading, reload } = useLoad(getDoctorPatients);
  const patients = data?.patients ?? [];

  // "Write a note" on a patient's record opens this page with the patient already chosen.
  const [search] = useSearchParams();
  const [chosen, setPatientId] = useState(search.get("patient") ?? "");
  const patientId = patients.some((patient) => String(patient.id) === chosen) ? chosen : "";
  const [mode, setMode] = useState("text");
  const [transcript, setTranscript] = useState("");
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(null); // what is running, as shown to the doctor
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);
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
    setDraft({ mode: result.mode, notes: result.notes, medications: result.medications });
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

  const handleUpload = (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file?.size > MAX_AUDIO_BYTES) {
      // Checked here too, so nobody waits for a long upload that will be refused.
      setSaved(null);
      setError("Audio files must be 10 MB or smaller");
    } else if (file) {
      run("Transcribing and drafting notes…", async () =>
        showDraft((await postDoctorScribeAudio(patientId, file)).data)
      );
    }
  };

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

  const editMedication = (index, field, value) =>
    setDraft((prev) => ({
      ...prev,
      medications: prev.medications.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    }));

  const handleSave = () =>
    run("Saving…", async () => {
      const response = await saveConsultation({
        patient_id: Number(patientId),
        soap_notes: draft.notes,
        transcript,
        medications: draft.medications
          .filter((item) => item.name?.trim())
          .map(({ name, dosage, frequency, duration, instructions }) => ({
            name,
            dosage,
            frequency,
            duration,
            instructions,
          })),
      });
      reset();
      setSaved(response.data.message);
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
          <Field label="Patient" className="max-w-md">
            <select
              value={patientId}
              disabled={locked}
              onChange={(event) => {
                // A draft belongs to one patient, so changing patient clears it.
                setPatientId(event.target.value);
                setSaved(null);
                reset();
              }}
              className={fieldClass}
            >
              <option value="">Choose a patient</option>
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.name}, age {patient.age}
                </option>
              ))}
            </select>
          </Field>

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

          {mode === "upload" && (
            <Field label="Audio file" className="max-w-xl">
              <input type="file" accept="audio/*" disabled={!patientId || locked} onChange={handleUpload} aria-describedby="audio-hint" className={fieldClass} />
              <span id="audio-hint" className="mt-1 block font-normal text-ink-muted">WAV, MP3, FLAC, OGG or WebM, up to 10 MB</span>
            </Field>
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
          {!patientId && <p className="text-sm text-ink-muted">Choose a patient first.</p>}

          {busy && <p role="status" className="text-sm text-ink-muted">{busy}</p>}
          {error && <Alert tone="error">{error}</Alert>}
          {saved && <Alert tone="success" focus>{saved}</Alert>}
        </Card>

        {draft && (
          <Card title="Draft to check" className="space-y-5">
            <Alert tone={draft.mode === "ai" ? "neutral" : "warning"}>
              {draft.mode === "ai"
                ? "Drafted by AI and may contain mistakes. Check it against the consultation before saving."
                : "AI is unavailable, so this is a blank template. Nothing here was generated."}
            </Alert>

            <Field label="SOAP notes">
              <textarea className={`${fieldClass} min-h-64`} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </Field>

            <div>
              <h3 className="text-sm font-semibold">Medicines mentioned</h3>
              {draft.medications.length === 0 && <Empty>None found in the transcript.</Empty>}
              <div className="mt-2 divide-y divide-line">
                {draft.medications.map((item, index) => (
                  <div key={index} role="group" aria-label={`Medicine ${index + 1}`} className="grid gap-3 py-3 sm:grid-cols-2 xl:grid-cols-[repeat(4,1fr)_auto] xl:items-end">
                    {MED_FIELDS.map((field) => (
                      <Field key={field} label={<span className="capitalize">{field}</span>}>
                        <input value={item[field] ?? ""} onChange={(event) => editMedication(index, field, event.target.value)} className={fieldClass} />
                      </Field>
                    ))}
                    <Button variant="secondary" aria-label={`Remove medicine ${index + 1}`}
                      onClick={() => setDraft({ ...draft, medications: draft.medications.filter((_, i) => i !== index) })}>
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
              <Button variant="secondary" className="mt-3" onClick={() => setDraft({ ...draft, medications: [...draft.medications, { name: "" }] })}>
                Add medicine
              </Button>
            </div>

            <div className="flex flex-wrap gap-3 border-t border-line pt-5">
              <Button disabled={locked || !draft.notes.trim()} onClick={handleSave}>Approve and save to record</Button>
              <Button variant="secondary" disabled={locked} onClick={reset}>Discard</Button>
            </div>
          </Card>
        )}
      </LoadState>
    </div>
  );
};

export default AIScribe;
