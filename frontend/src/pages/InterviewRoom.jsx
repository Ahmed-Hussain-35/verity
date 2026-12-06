import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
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

  const load = useCallback(async () => {
    const d = await api(`/api/interviews/${id}`);
    if (d.status === "completed") {
      navigate(`/interview/${id}/report`, { replace: true });
      return;
    }
    setInterview(d);
  }, [id, navigate]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  if (error && !interview)
    return (
      <div className="page">
        <div className="error">{error}</div>
      </div>
    );
  if (!interview) return <p className="muted center">Loading interview...</p>;

  const current = interview.questions.find((q) => !q.answered);
  const answeredCount = interview.questions.filter((q) => q.answered).length;

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api(`/api/interviews/${id}/answer`, {
        method: "POST",
        body: { questionId: current._id, answer },
      });
      setAnswer("");
      if (r.status === "completed") {
        navigate(`/interview/${id}/report`, { replace: true });
        return;
      }
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function endInterview() {
    const ok = window.confirm(
      "End this interview now?\n\nQuestions you have not answered will be skipped, and you cannot continue afterwards. Your full report will appear in your history."
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/api/interviews/${id}/finish`, { method: "POST" });
      navigate(`/interview/${id}/report`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand">Verity</span>
        <span className="muted">{interview.role}</span>
      </header>

      <div className="room-bar">
        <span className="muted">Question {answeredCount + 1}</span>
        <button className="btn danger small-btn" onClick={endInterview} disabled={busy}>
          End interview
        </button>
      </div>

      {current ? (
        <div className="card room-card">
          <div className="round-title">{ROUND_LABEL[current.round]}</div>
          <h2 className="q-text">{current.text}</h2>
          <form onSubmit={submit} className="stack" style={{ marginTop: 16 }}>
            <textarea
              rows={8}
              placeholder="Type your answer the way you would say it in the interview. Voice is coming soon."
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              required
            />
            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={busy || !answer.trim()}>
              {busy ? "Saving your answer..." : "Submit answer"}
            </button>
          </form>
        </div>
      ) : (
        <div className="card">
          <p className="muted">All questions are answered.</p>
          {error && <div className="error">{error}</div>}
          <button className="btn" onClick={endInterview} disabled={busy}>
            {busy ? "Finishing..." : "View your report"}
          </button>
        </div>
      )}
    </div>
  );
}