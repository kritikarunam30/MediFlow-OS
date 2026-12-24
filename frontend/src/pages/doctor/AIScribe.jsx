import { useEffect, useRef, useState } from "react";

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
import Navbar from "../../components/Navbar.jsx";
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

  const [patientId, setPatientId] = useState("");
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
  const primary = "px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-600";
  const secondary = "px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className="space-y-8">
      <Navbar title="AI Scribe" subtitle="Consultation Assistant" />
      <LoadState
        loading={loading}
        error={loadError}
        onRetry={reload}
        hasData={!!data}
        empty={!!data && patients.length === 0}
        emptyText="You have no patients yet. The scribe needs a patient to attach notes to."
      >
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <label className="block text-sm font-semibold text-slate-700">
            Patient
            <select
              value={patientId}
              disabled={locked}
              onChange={(event) => {
                // A draft belongs to one patient, so changing patient clears it.
                setPatientId(event.target.value);
                setSaved(null);
                reset();
              }}
              className="mt-2 block w-full max-w-md rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
            >
              <option value="">Choose a patient</option>
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.name}, age {patient.age}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Input method">
            {MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={mode === item.id}
                disabled={locked}
                onClick={() => setMode(item.id)}
                className={mode === item.id ? primary : secondary}
              >
                {item.label}
              </button>
            ))}
          </div>

          {mode === "record" && (
            <div className="flex flex-wrap items-center gap-3">
              {recording === "idle" ? (
                <button type="button" className={primary} disabled={!patientId || locked} onClick={startRecording}>
                  Start recording
                </button>
              ) : (
                <>
                  <button type="button" className={secondary} onClick={togglePause}>
                    {recording === "paused" ? "Resume" : "Pause"}
                  </button>
                  <button type="button" className={primary} onClick={stopRecording}>
                    Stop and transcribe
                  </button>
                  <span className="font-mono text-slate-700">{formatTime(seconds)}</span>
                </>
              )}
              <p className="w-full text-xs text-slate-500">The transcript appears after you stop recording.</p>
            </div>
          )}

          {mode === "upload" && (
            <label className="block text-sm font-semibold text-slate-700">
              Audio file
              <input
                type="file"
                accept="audio/*"
                disabled={!patientId || locked}
                onChange={handleUpload}
                className="mt-2 block w-full text-sm font-normal text-slate-600"
              />
              <span className="text-xs font-normal text-slate-500">WAV, MP3, FLAC, OGG or WebM, up to 10 MB</span>
            </label>
          )}

          {(mode === "text" || transcript) && (
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Conversation transcript
                <textarea
                  className="mt-2 w-full min-h-[160px] border border-slate-200 rounded-xl p-3 text-sm font-normal text-slate-900"
                  value={transcript}
                  maxLength={20000}
                  disabled={locked}
                  onChange={(event) => setTranscript(event.target.value)}
                  placeholder="Paste or type a made-up consultation…"
                />
              </label>
              <button
                type="button"
                className={`mt-3 ${primary}`}
                onClick={() => generate(transcript)}
                disabled={locked || !patientId || !transcript.trim()}
              >
                Draft notes
              </button>
              {!patientId && <p className="mt-2 text-xs text-slate-500">Choose a patient first.</p>}
            </div>
          )}

          {busy && <p role="status" className="text-sm text-slate-600">{busy}</p>}
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {saved && <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{saved}</p>}
        </div>

        {draft && (
          <div className="mt-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <p
              className={`rounded-xl border px-4 py-3 text-sm ${
                draft.mode === "ai" ? "border-blue-200 bg-blue-50 text-blue-900" : "border-amber-300 bg-amber-50 text-amber-900"
              }`}
            >
              {draft.mode === "ai"
                ? "Drafted by AI and may contain mistakes. Check it against the consultation before saving."
                : "AI is unavailable, so this is a blank template. Nothing here was generated."}
            </p>

            <label className="block text-lg font-semibold text-slate-900">
              SOAP notes
              <textarea
                className="mt-3 w-full min-h-[260px] text-sm font-normal text-slate-700 border border-slate-200 rounded-xl p-3"
                value={draft.notes}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              />
            </label>

            <div>
              <h3 className="text-lg font-semibold text-slate-900">Medicines mentioned</h3>
              {draft.medications.length === 0 && <p className="mt-2 text-sm text-slate-500">None found in the transcript.</p>}
              <div className="mt-3 space-y-3">
                {draft.medications.map((item, index) => (
                  <div key={index} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2 xl:grid-cols-5">
                    {MED_FIELDS.map((field) => (
                      <label key={field} className="text-xs capitalize text-slate-500">
                        {field}
                        <input
                          value={item[field] ?? ""}
                          onChange={(event) => editMedication(index, field, event.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-900"
                        />
                      </label>
                    ))}
                    <button
                      type="button"
                      className={`${secondary} self-end`}
                      onClick={() => setDraft({ ...draft, medications: draft.medications.filter((_, i) => i !== index) })}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className={`mt-3 ${secondary}`}
                onClick={() => setDraft({ ...draft, medications: [...draft.medications, { name: "" }] })}
              >
                Add medicine
              </button>
            </div>

            <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-4">
              <button type="button" className={primary} disabled={locked || !draft.notes.trim()} onClick={handleSave}>
                Approve and save to record
              </button>
              <button type="button" className={secondary} disabled={locked} onClick={reset}>
                Discard
              </button>
            </div>
          </div>
        )}
      </LoadState>
    </div>
  );
};

export default AIScribe;
