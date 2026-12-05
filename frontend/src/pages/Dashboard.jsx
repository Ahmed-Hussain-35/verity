import { useEffect, useState } from "react";
import { useAuth } from "../AuthContext";
import { api } from "../api";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [list, setList] = useState([]);
  const [role, setRole] = useState("");
  const [level, setLevel] = useState("fresher");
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
      const interview = await api("/api/interviews", { method: "POST", body: { role, level } });
      setCreated(interview);
      setList([interview, ...list]);
      setRole("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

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
          <form className="card row" onSubmit={create}>
            <input
              placeholder="Role (e.g. Frontend Developer)"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              required
            />
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="fresher">Fresher</option>
              <option value="junior">Junior</option>
              <option value="mid">Mid</option>
              <option value="senior">Senior</option>
            </select>
            <button className="btn" disabled={busy}>
              {busy ? "Generating questions..." : "Start new interview"}
            </button>
          </form>
          {error && <div className="error">{error}</div>}

          {created && (
            <div className="card">
              <h3>Questions for {created.role}</h3>
              <ol>
                {created.questions.map((q) => (
                  <li key={q._id}>
                    {q.text} <span className="tag">{q.topic} · L{q.difficulty}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="card">
            <h3>Your interviews</h3>
            {list.length === 0 && <p className="muted">No interviews yet.</p>}
            {list.map((i) => (
              <div className="list-item" key={i._id}>
                <span>
                  {i.role} <span className="tag">{i.level}</span>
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