import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";

const ROUND_LABEL = {
  hr: "HR round",
  technical: "Technical round",
  behavioral: "Behavioral round",
};

const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const scoreOf = (q) =>
  ((q.scores?.correctness || 0) + (q.scores?.clarity || 0) + (q.scores?.depth || 0)) / 3;

export default function InterviewReport() {
  const { id } = useParams();
  const [interview, setInterview] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api(`/api/interviews/${id}`).then(setInterview).catch((e) => setError(e.message));
  }, [id]);

  if (error)
    return (
      <div className="page">
        <div className="error">{error}</div>
        <Link to="/">Back to your home</Link>
      </div>
    );
  if (!interview) return <p className="muted center">Loading report...</p>;

  if (interview.status !== "completed")
    return (
      <div className="page">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>This interview is still in progress</h2>
          <p className="muted">Your report appears here once you end the interview.</p>
          <Link className="btn" to={`/interview/${id}`}>Continue interview</Link>
        </div>
      </div>
    );

  if (interview.reportHidden)
    return (
      <div className="page">
        <header className="topbar">
          <span className="brand">Verity</span>
          <Link className="btn ghost" to="/">Back to home</Link>
        </header>
        <div className="card stack">
          <div className="round-title" style={{ marginTop: 0 }}>Interview submitted</div>
          <h2 style={{ margin: 0 }}>{interview.jobTitle || interview.role}</h2>
          {interview.company && <div className="muted">{interview.company}</div>}
          <div className="ok-box">
            Your interview responses have been recorded and sent to the recruiter for review.
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Detailed scores and feedback are restricted to the hiring team for this position.
          </p>
        </div>
      </div>
    );

  const answered = interview.questions.filter((q) => q.transcript);
  const skipped = interview.questions.length - answered.length;
  const overall = avg(answered.map(scoreOf));
  const confidence = avg(answered.map((q) => q.analysis?.confidence || 0));
  const weak = [...new Set(answered.filter((q) => scoreOf(q) < 3).map((q) => q.topic))];
  const unsure = [
    ...new Set(
      answered
        .filter((q) => q.analysis?.confusion && q.analysis.confusion !== "none")
        .map((q) => q.topic)
    ),
  ];
  const rounds = ["hr", "technical", "behavioral"]
    .map((key) => ({ key, qs: answered.filter((q) => q.round === key) }))
    .filter((r) => r.qs.length);

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand">Verity</span>
        <Link className="btn ghost" to="/">Back to home</Link>
      </header>

      <div className="card">
        <div className="round-title">Interview report</div>
        <h2 style={{ margin: "0 0 4px" }}>{interview.role}</h2>
        <p className="muted small" style={{ margin: 0 }}>
          {new Date(interview.createdAt).toLocaleString()}
        </p>

        {answered.length === 0 ? (
          <p className="muted">No questions were answered in this interview.</p>
        ) : (
          <>
            <p className="big-score">{overall.toFixed(1)} / 5</p>
            <div className="chips">
              <span className="chip">{answered.length} answered</span>
              {skipped > 0 && <span className="chip">{skipped} skipped</span>}
              <span className="chip">Avg confidence {confidence.toFixed(1)}/5</span>
              <span className="chip">{interview.mode} mode</span>
            </div>
            {weak.length > 0 && <p className="muted">Weak topics: {weak.join(", ")}</p>}
            {unsure.length > 0 && <p className="muted">Seemed unsure on: {unsure.join(", ")}</p>}
          </>
        )}
      </div>

      {rounds.map((r) => (
        <div className="card" key={r.key}>
          <div className="round-title">{ROUND_LABEL[r.key]}</div>
          <div className="chips">
            <span className="chip">Score {avg(r.qs.map(scoreOf)).toFixed(1)}/5</span>
            <span className="chip">
              Confidence {avg(r.qs.map((q) => q.analysis?.confidence || 0)).toFixed(1)}/5
            </span>
            <span className="chip">{r.qs.length} questions</span>
          </div>

          {r.qs.map((q) => (
            <div key={q._id} className="report-q">
              <b>
                {answered.indexOf(q) + 1}. {q.text}
              </b>
              <div className="chips">
                <span className="chip">Correctness {q.scores?.correctness ?? "-"}/5</span>
                <span className="chip">Clarity {q.scores?.clarity ?? "-"}/5</span>
                <span className="chip">Depth {q.scores?.depth ?? "-"}/5</span>
                <span className="chip">Confidence {q.analysis?.confidence}/5</span>
                <span className={`chip ${q.analysis?.confusion !== "none" ? "warn" : ""}`}>
                  Confusion: {q.analysis?.confusion}
                </span>
                <span className="chip">Filler words {q.analysis?.fillerWords}</span>
                <span className="chip">{q.analysis?.wordCount} words</span>
              </div>
              <div className="muted small">Your answer</div>
              <div className="answer-box">{q.transcript}</div>
              {q.analysis?.note && <p className="muted small">{q.analysis.note}</p>}
              <p>{q.feedback}</p>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}