import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";

const ROUND_LABEL = {
  hr: "HR round",
  technical: "Technical round",
  behavioral: "Behavioral round",
};

export default function InterviewRoom() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [interview, setInterview] = useState(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [phase, setPhase] = useState("question"); // question | feedback | summary

  useEffect(() => {
    api(`/api/interviews/${id}`)
      .then((d) => {
        if (d.status === "completed") navigate(`/interview/${id}/report`, { replace: true });
        else setInterview(d);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error && !interview)
    return (
      <div className="page">
        <div className="error">{error}</div>
        <Link to="/">Back to dashboard</Link>
      </div>
    );
  if (!interview) return <p className="muted center">Loading interview...</p>;

  const questions = interview.questions;
  const current = questions.find((q) => !q.scores?.correctness);
  const roundQs = current ? questions.filter((q) => q.round === current.round) : [];
  const position = current ? roundQs.findIndex((q) => q._id === current._id) + 1 : 0;
  const answeredCount = questions.filter((q) => q.scores?.correctness).length;
  const rq = result?.question;

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api(`/api/interviews/${id}/answer`, {
        method: "POST",
        body: { questionId: current._id, answer },
      });
      const fresh = await api(`/api/interviews/${id}`);
      setInterview(fresh);
      setResult(r);
      setAnswer("");
      setPhase("feedback");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function afterFeedback() {
    if (!current) return navigate(`/interview/${id}/report`);
    setPhase(result.roundComplete ? "summary" : "question");
  }

  async function finishHere() {
    await api(`/api/interviews/${id}/finish`, { method: "POST" }).catch(() => {});
    navigate(`/interview/${id}/report`);
  }

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand">Verity</span>
        <div className="topbar-right">
          <span className="muted">{answeredCount} answered</span>
          <Link className="btn ghost" to="/">Leave (progress is saved)</Link>
        </div>
      </header>

      {phase === "question" && current && (
        <div className="card">
          <div className="round-title">
            {ROUND_LABEL[current.round]} · Question {position}
            {interview.mode === "fixed" ? ` of ${roundQs.length}` : ""}
          </div>
          <h2 className="q-text">{current.text}</h2>
          <div>
            <span className="tag">{current.topic}</span>
            {current.round === "technical" && <span className="tag">Level {current.difficulty}</span>}
          </div>
          <form onSubmit={submit} className="stack" style={{ marginTop: 16 }}>
            <textarea
              rows={7}
              placeholder="Type your answer the way you would say it in an interview. Voice answers are coming soon."
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              required
            />
            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={busy || !answer.trim()}>
              {busy ? "Evaluating your answer..." : "Submit answer"}
            </button>
          </form>
        </div>
      )}

      {phase === "feedback" && rq && (
        <div className="card">
          <div className="round-title">Your result</div>
          <p className="muted" style={{ marginTop: 0 }}>{rq.text}</p>
          <div className="chips">
            <span className="chip">Correctness {rq.scores.correctness}/5</span>
            <span className="chip">Clarity {rq.scores.clarity}/5</span>
            <span className="chip">Depth {rq.scores.depth}/5</span>
            <span className="chip">Confidence {rq.analysis.confidence}/5</span>
            <span className={`chip ${rq.analysis.confusion !== "none" ? "warn" : ""}`}>
              Confusion: {rq.analysis.confusion}
            </span>
          </div>
          <p>{rq.analysis.note}</p>
          <p className="muted">{rq.feedback}</p>
          {result.extraAdded && (
            <p className="muted">A follow-up question was added based on your answers.</p>
          )}
          <button className="btn" onClick={afterFeedback}>
            {current ? "Continue" : "See final report"}
          </button>
        </div>
      )}

      {phase === "summary" && result?.summary && current && (
        <div className="card">
          <div className="round-title">{ROUND_LABEL[rq.round]} complete</div>
          <p className="big-score">{result.summary.avgScore} / 5</p>
          <p>
            {result.summary.avgScore >= 4
              ? "Strong round."
              : result.summary.avgScore >= 3
              ? "Decent round, with room to improve."
              : "This round needs more practice."}
          </p>
          <div className="chips">
            <span className="chip">{result.summary.questions} questions</span>
            <span className="chip">Avg confidence {result.summary.avgConfidence}/5</span>
          </div>
          {result.summary.confusedOn.length > 0 && (
            <p className="muted">You seemed unsure on: {result.summary.confusedOn.join(", ")}</p>
          )}
          {result.summary.weakTopics.length > 0 && (
            <p className="muted">Weak topics: {result.summary.weakTopics.join(", ")}</p>
          )}
          <p>Next up: <b>{ROUND_LABEL[current.round]}</b>. Do you want to continue?</p>
          <div className="actions">
            <button className="btn" onClick={() => setPhase("question")}>
              Continue to {ROUND_LABEL[current.round]}
            </button>
            <button className="btn ghost" onClick={finishHere}>Finish here</button>
          </div>
        </div>
      )}
    </div>
  );
}