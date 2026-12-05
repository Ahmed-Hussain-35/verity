import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { api } from "../api";

const EXPERIENCE_LABEL = {
  fresher: "Fresher (0 yrs)",
  "1-3": "1-3 years",
  "3-5": "3-5 years",
  "5+": "5+ years",
};

// keep these in sync with FIXED_COUNTS and DYNAMIC in backend/routes/interviews.js
const ROUNDS = {
  hr: { label: "HR round", desc: "Introduction, motivation, strengths", fixed: 3, min: 2, max: 5 },
  technical: { label: "Technical round", desc: "Role-specific questions on your topics", fixed: 6, min: 5, max: 12 },
  behavioral: { label: "Behavioral round", desc: "Situational and teamwork questions", fixed: 3, min: 2, max: 5 },
};

const MODES = {
  fixed: { label: "Fixed", desc: "Same number of questions every time. Predictable length." },
  dynamic: {
    label: "Dynamic",
    desc: "Adapts to your answers. Extra questions if you are borderline or confused, ends a round early once your level is clear.",
  },
};

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [list, setList] = useState([]);
  const [role, setRole] = useState("");
  const [experience, setExperience] = useState("fresher");
  const [topics, setTopics] = useState("");
  const [mode, setMode] = useState("fixed");
  const [picked, setPicked] = useState(["hr", "technical", "behavioral"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isCandidate = user.role === "candidate";

  const countLabel = (key) =>
    mode === "fixed" ? `${ROUNDS[key].fixed} questions` : `${ROUNDS[key].min}-${ROUNDS[key].max} questions`;

  const totalLabel =
    mode === "fixed"
      ? `${picked.reduce((s, k) => s + ROUNDS[k].fixed, 0)}`
      : `${picked.reduce((s, k) => s + ROUNDS[k].min, 0)}-${picked.reduce((s, k) => s + ROUNDS[k].max, 0)}`;

  useEffect(() => {
    if (isCandidate) api("/api/interviews").then(setList).catch(() => {});
  }, [isCandidate]);

  const toggle = (key) =>
    setPicked(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]);

  async function create(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const interview = await api("/api/interviews", {
        method: "POST",
        body: {
          role,
          experience,
          topics: topics.split(",").map((t) => t.trim()).filter(Boolean),
          rounds: picked,
          mode,
        },
      });
      navigate(`/interview/${interview._id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const dateOf = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand">Verity</span>
        <div className="topbar-right">
          <span className="muted">
            {user.name} · {user.role}
          </span>
          <button className="btn ghost" onClick={logout}>Log out</button>
        </div>
      </header>

      {!isCandidate && (
        <div className="card">
          <h2>Recruiter dashboard</h2>
          <p className="muted">Interview links and integrity reports will appear here.</p>
        </div>
      )}

      {isCandidate && (
        <>
          <form className="card stack" onSubmit={create}>
            <h2 style={{ margin: 0 }}>Set up your interview</h2>
            <input
              placeholder="Role (e.g. Frontend Developer)"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              required
            />
            <select value={experience} onChange={(e) => setExperience(e.target.value)}>
              {Object.entries(EXPERIENCE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
            <input
              placeholder="Focus topics, separated by commas (optional) e.g. React, DSA, DBMS"
              value={topics}
              onChange={(e) => setTopics(e.target.value)}
            />

            <div className="muted">Number of questions</div>
            <div className="round-grid">
              {Object.entries(MODES).map(([key, m]) => (
                <label key={key} className={`round-card ${mode === key ? "on" : ""}`}>
                  <span className="round-head">
                    <input type="radio" name="mode" checked={mode === key} onChange={() => setMode(key)} />
                    <span>{m.label}</span>
                  </span>
                  <p className="muted small">{m.desc}</p>
                </label>
              ))}
            </div>

            <div className="muted">Choose your rounds</div>
            <div className="round-grid">
              {Object.entries(ROUNDS).map(([key, r]) => {
                const on = picked.includes(key);
                return (
                  <div key={key} className={`round-card ${on ? "on" : ""}`}>
                    <label className="round-head">
                      <input type="checkbox" checked={on} onChange={() => toggle(key)} />
                      <span>{r.label}</span>
                    </label>
                    <p className="muted small">{r.desc}</p>
                    <span className="muted small">{countLabel(key)}</span>
                  </div>
                );
              })}
            </div>

            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={busy || picked.length === 0}>
              {busy ? "Preparing your interview..." : `Start interview · ${totalLabel} questions`}
            </button>
          </form>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Your interviews</h3>
            {list.length === 0 && <p className="muted">No interviews yet.</p>}
            {list.map((i) => (
              <Link
                className="list-item"
                key={i._id}
                to={i.status === "completed" ? `/interview/${i._id}/report` : `/interview/${i._id}`}
              >
                <span>
                  {i.role}{" "}
                  {i.experience && <span className="tag">{EXPERIENCE_LABEL[i.experience]}</span>}
                  {i.mode && <span className="tag">{i.mode}</span>}
                  <span className="muted small"> {dateOf(i.createdAt)}</span>
                </span>
                <span className="muted">{i.status === "completed" ? "View report" : "Resume"}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}