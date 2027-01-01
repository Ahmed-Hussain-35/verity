import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import ScoreRing from "./ScoreRing";

export default function ApplyModal({ job, onClose }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const savedName = user?.profile?.savedResumeName || "";
  const [useSaved, setUseSaved] = useState(Boolean(savedName));
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const form = new FormData();
      if (useSaved && savedName) {
        form.append("useSavedResume", "true");
      } else {
        form.append("resume", file);
      }
      setResult(await api(`/api/applications/apply/${job._id}`, { method: "POST", body: form }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>Apply: {job.title}</h3>

        {!result && (
          <form className="stack" onSubmit={submit}>
            <p className="muted small" style={{ margin: 0 }}>
              Upload your resume as a PDF or Word (.docx) file (max 5 MB). The AI checks it against this job before the interview.
            </p>
            {savedName && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={useSaved}
                  onChange={(e) => setUseSaved(e.target.checked)}
                />
                <span className="small" style={{ margin: 0 }}>
                  Use saved profile resume: <strong>{savedName}</strong>
                </span>
              </label>
            )}
            {(!useSaved || !savedName) && (
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => {
                  const picked = e.target.files?.[0] || null;
                  if (picked && picked.size > 5 * 1024 * 1024) {
                    setError("File exceeds 5 MB limit — upload a smaller PDF or Word document.");
                    setFile(null);
                    e.target.value = "";
                    return;
                  }
                  setError("");
                  setFile(picked);
                }}
                required
              />
            )}
            {error && <div className="error">{error}</div>}
            <div className="actions">
              <button className="btn" disabled={busy || (!(useSaved && savedName) && !file)}>
                {busy ? "Analysing your resume..." : "Submit application"}
              </button>
              <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            </div>
          </form>
        )}

        {result && (
          <div className="stack fade-in">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 16 }}>
              <ScoreRing value={result.match.score || 0} max={100} label="ATS Match" size={88} />
              <span className={`verdict-stamp ${result.passed ? "ok" : "warn"}`}>
                {result.passed ? "✓ ATS Passed · Interview Unlocked" : "Below Role Cutoff"}
              </span>
            </div>
            <div className={result.passed ? "ok-box" : "error"}>
              {result.passed
                ? "Your resume matches this job. You are eligible for the interview."
                : !result.match.cgpaOk
                ? `Your CGPA is below the minimum of ${result.minCgpa} for this job.`
                : `Your resume does not match this job well enough (needs ${result.cutoff}%).`}
            </div>
            <p className="muted">{result.match.remark}</p>
            {result.match.matchedSkills.length > 0 && (
              <div className="chips" style={{ margin: 0 }}>
                {result.match.matchedSkills.map((s, idx) => (
                  <span
                    className="tag chip-cascade"
                    style={{ animationDelay: `${idx * 45}ms` }}
                    key={s}
                  >
                    ✓ {s}
                  </span>
                ))}
              </div>
            )}
            {result.match.missingSkills.length > 0 && (
              <>
                <div className="muted small">Missing skills</div>
                <div className="chips" style={{ margin: 0 }}>
                  {result.match.missingSkills.map((s, idx) => (
                    <span
                      className="chip warn chip-cascade"
                      style={{ animationDelay: `${idx * 45}ms` }}
                      key={s}
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </>
            )}
            <div className="actions">
              {result.passed && (
                <button className="btn" onClick={() => navigate(`/lobby/${result.id}`)}>
                  Go to interview lobby
                </button>
              )}
              <button className="btn ghost" onClick={onClose}>
                {result.passed ? "Later" : "Close"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}