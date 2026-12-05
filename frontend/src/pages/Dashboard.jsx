import { useEffect, useState } from "react";
import { useAuth } from "../AuthContext";
import { api } from "../api";

const EXPERIENCE_LABEL = {
  fresher: "Fresher (0 yrs)",
  "1-3": "1-3 years",
  "3-5": "3-5 years",
  "5+": "5+ years",
};
const ROUND_LABEL = { hr: "HR round", technical: "Technical round", behavioral: "Behavioral round" };

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [list, setList] = useState([]);
  const [role, setRole] = useState("");
  const [experience, setExperience] = useState("fresher");
  const [topics, setTopics] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);

  const isCandidate = user.role === "candidate";

  useEffect(() => {
    if (isCandidate) api("/api/interviews").then(setList).catch(() => {});
  }, [isCandidate]);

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
        },
      });
      setCreated(interview);
      setList([interview, ...list]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const rounds = created
    ? ["hr", "technical", "behavioral"].map((r) => ({
        key: r,
        items: created.questions.filter((q) => q.round === r),
      }))
    : [];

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
            <p className="muted" style={{ margin: 0 }}>
              9 questions: HR round, technical round and behavioral round.
            </p>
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
            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={busy}>
              {busy ? "Preparing your interview..." : "Start interview"}
            </button>
          </form>

          {created && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>
                {created.role} · {EXPERIENCE_LABEL[created.experience]}
              </h3>
              <p className="muted">Interview room coming in the next step. Here is what was generated:</p>
              {rounds.map((r) => (
                <div key={r.key}>
                  <div className="round-title">{ROUND_LABEL[r.key]}</div>
                  <ol>
                    {r.items.map((q) => (
                      <li key={q._id}>
                        {q.text} <span className="tag">{q.topic} · L{q.difficulty}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Your interviews</h3>
            {list.length === 0 && <p className="muted">No interviews yet.</p>}
            {list.map((i) => (
              <div className="list-item" key={i._id}>
                <span>
                  {i.role}{" "}
                  {i.experience && <span className="tag">{EXPERIENCE_LABEL[i.experience]}</span>}
                </span>
                <span className="muted">{i.status}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}