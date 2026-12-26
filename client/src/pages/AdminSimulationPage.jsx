import { useRef, useState } from "react";
import { ArrowLeft, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { getApiErrorMessage } from "../api/client.js";
import { simulateMatch } from "../api/matches.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { FormError, PageHeading } from "../components/Shared.jsx";

function blankEvent() {
  return { innings: "1", over: "1", ball: "1", runs: "0", extraType: "none", extraRuns: "0", wicket: false };
}

function toSimulationEvents(formEvents) {
  return formEvents.map((event) => {
    const innings = Number(event.innings);
    const over = Number(event.over);
    const ball = Number(event.ball);
    const runs = Number(event.runs);
    const extraRuns = Number(event.extraRuns);
    if (
      !Number.isSafeInteger(innings) || innings < 1 ||
      !Number.isSafeInteger(over) || over < 1 ||
      !Number.isSafeInteger(ball) || ball < 1 ||
      !Number.isSafeInteger(runs) || runs < 0 ||
      !Number.isSafeInteger(extraRuns) || extraRuns < 0 || extraRuns > runs ||
      !["none", "wide", "no-ball", "bye", "leg-bye"].includes(event.extraType) ||
      (event.extraType === "none" ? extraRuns !== 0 : extraRuns < 1) ||
      typeof event.wicket !== "boolean"
    ) {
      throw new Error("Every event needs positive innings, over, and ball values, non-negative runs, and a wicket choice.");
    }
    return { innings, over, ball, runs, extraType: event.extraType, extraRuns, wicket: event.wicket };
  });
}

export default function AdminSimulationPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const submissionInProgress = useRef(false);
  const [events, setEvents] = useState([blankEvent()]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  function updateEvent(index, field, value) {
    setEvents((current) =>
      current.map((event, currentIndex) =>
        currentIndex === index ? { ...event, [field]: value } : event
      )
    );
    setError("");
    setProgress(null);
    setResult(null);
  }

  function addEvent() {
    setEvents((current) => current.length < 30 ? [...current, blankEvent()] : current);
  }

  function removeEvent(index) {
    setEvents((current) => current.length > 1 ? current.filter((_, currentIndex) => currentIndex !== index) : current);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submissionInProgress.current) {
      return;
    }
    setError("");
    setProgress(null);
    setResult(null);
    if (events.length < 1 || events.length > 30) {
      setError("A simulation must contain between 1 and 30 events.");
      return;
    }
    let requestEvents;
    try {
      requestEvents = toSimulationEvents(events);
    } catch (validationError) {
      setError(validationError.message);
      return;
    }
    const confirmed = window.confirm(
      `Start this simulation with ${requestEvents.length} event${requestEvents.length === 1 ? "" : "s"}? This action cannot be automatically retried.`
    );
    if (!confirmed) {
      return;
    }

    submissionInProgress.current = true;
    setSubmitting(true);
    try {
      setResult(await simulateMatch(id, requestEvents));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Simulation failed. Do not retry automatically."));
      setProgress(requestError.response?.data?.error?.progress || null);
    } finally {
      submissionInProgress.current = false;
      setSubmitting(false);
    }
  }

  if (user?.role !== "admin") {
    return <FormError>Administrator access is required.</FormError>;
  }

  return (
    <>
      <Link className="back-link" to={`/matches/${encodeURIComponent(id)}`}>
        <ArrowLeft aria-hidden="true" size={15} />
        Back to match
      </Link>
      <PageHeading
        description="Submit one ordered batch to the administrator-only simulation endpoint."
        eyebrow="Administrator tool"
        title="Match simulation"
      />
      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200/20 bg-amber-300/10 p-4 text-sm leading-6 text-amber-100">
        <ShieldCheck aria-hidden="true" className="mt-0.5 shrink-0 text-amber-200" size={18} />
        <p>
          A failed simulation may have partially committed events. Those events may already be visible on the live scoreboard.
          The client will not retry or replay a failed request.
        </p>
      </div>
      <form className="content-panel" onSubmit={handleSubmit}>
        <div className="panel-heading">
          <div>
            <p className="panel-eyebrow">Ordered event batch</p>
            <h2>Simulation events <span className="text-sm font-normal text-white/45">({events.length}/30)</span></h2>
          </div>
          <button className="button-secondary" disabled={events.length >= 30 || submitting} onClick={addEvent} type="button">
            <Plus aria-hidden="true" size={15} />
            Add event
          </button>
        </div>
        <div className="space-y-3">
          {events.map((event, index) => (
            <fieldset className="simulation-event" key={index}>
              <legend className="px-1 text-xs font-semibold text-white/65">Event {index + 1}</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                {["innings", "over", "ball", "runs", "extraRuns"].map((field) => (
                  <label className="block text-xs font-medium capitalize text-white/65" key={field}>
                    {field}
                    <input
                      className="field-input mt-1.5"
                      inputMode="numeric"
                      min={field === "runs" ? "0" : "1"}
                      onChange={(inputEvent) => updateEvent(index, field, inputEvent.target.value)}
                      required
                      type="number"
                      value={event[field]}
                    />
                  </label>
                ))}
                <label className="block text-xs font-medium text-white/65">
                  Extra type
                  <select className="field-input mt-1.5" onChange={(inputEvent) => updateEvent(index, "extraType", inputEvent.target.value)} value={event.extraType}>
                    <option value="none">None</option>
                    <option value="wide">Wide</option>
                    <option value="no-ball">No-ball</option>
                    <option value="bye">Bye</option>
                    <option value="leg-bye">Leg-bye</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end rounded-xl border border-white/10 bg-pitch-950/70 px-3 py-3 text-sm text-white/75">
                  <input
                    checked={event.wicket}
                    onChange={(inputEvent) => updateEvent(index, "wicket", inputEvent.target.checked)}
                    type="checkbox"
                  />
                  Wicket
                </label>
              </div>
              <button
                aria-label={`Remove event ${index + 1}`}
                className="button-quiet mt-3 !px-2 !py-1.5 text-xs text-rose-200 hover:bg-rose-300/10"
                disabled={events.length <= 1 || submitting}
                onClick={() => removeEvent(index)}
                type="button"
              >
                <Trash2 aria-hidden="true" size={13} />
                Remove event
              </button>
            </fieldset>
          ))}
        </div>
        <p className="mt-4 text-xs leading-5 text-white/45">
          Runs means total team runs on the delivery (including extras). Extra runs are the portion not credited to the batter; wides and no-balls do not count as legal balls. The backend enforces administrator access.
        </p>
        <div className="mt-5 space-y-3">
          <FormError>{error}</FormError>
          {progress ? (
            <div aria-live="polite" className="progress-card" role="status">
              {progress.status === "verified" ? (
                <p>
                  Verified persisted progress: {progress.eventCount} event(s)
                  {progress.firstSeq != null && progress.lastSeq != null
                    ? `, sequence ${progress.firstSeq}–${progress.lastSeq}`
                    : ", no event sequence range"}.
                </p>
              ) : (
                <p>Simulation progress is unknown; persisted state could not be verified.</p>
              )}
              <p className="mt-1 text-xs text-white/55">Some committed events may already be visible on the live scoreboard.</p>
            </div>
          ) : null}
          {result ? (
            <div aria-live="polite" className="success-message" role="status">
              Simulation completed: {result.eventCount} events, sequence {result.firstSeq}–{result.lastSeq}.
            </div>
          ) : null}
          <button className="button-primary" disabled={submitting} type="submit">
            {submitting ? "Simulation in progress..." : "Start simulation"}
          </button>
        </div>
      </form>
    </>
  );
}
