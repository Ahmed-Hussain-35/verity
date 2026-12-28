import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import Topbar from "../components/Topbar";

export default function TestMode() {
  const { user } = useAuth();
  const { toast } = useUI();
  const navigate = useNavigate();

  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState(null);
  const [recentTests, setRecentTests] = useState([]);

  useEffect(() => {
    api("/api/interviews")
      .then((list) => setRecentTests((list || []).filter((i) => i.isTestMode).slice(0, 6)))
      .catch(() => {});
  }, []);

  async function launchVoiceProctorTest() {
    setBusy(true);
    try {
      const iv = await api("/api/interviews/practice", {
        method: "POST",
        body: {
          role: "Fullstack QA Test",
          experience: "fresher",
          rounds: ["hr", "technical"],
          mode: "fixed",
          isTestMode: true,
        },
      });
      navigate(`/lobby/interview/${iv._id}?test=1`);
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function checkHealth() {
    try {
      const h = await api("/api/health");
      setHealth(h);
      toast("Health check complete", "ok");
    } catch (err) {
      toast(err.message, "error");
    }
  }

  return (
    <div className="page">
      <Topbar />

      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <span className="chip warn">Temporary Test Mode</span>
            <h2 style={{ margin: "8px 0 4px" }}>Quick Feature Test Bench</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Temporary shortcuts to test voice, proctoring, calibration, and backend health without posting jobs.
            </p>
          </div>
          <Link className="btn ghost small-btn" to="/dashboard">Back to dashboard</Link>
        </div>
      </div>

      <div className="two-col">
        <div className="card stack">
          <div className="round-title" style={{ marginTop: 0 }}>1. Voice + Proctoring Room</div>
          <p className="muted small" style={{ margin: 0 }}>
            Launches an HR + Technical test room with live camera, eye/phone proctoring, live flagged events feed, and Whisper voice answers enabled together.
          </p>
          {user?.role === "candidate" ? (
            <button className="btn" onClick={launchVoiceProctorTest} disabled={busy}>
              {busy ? "Starting test room..." : "Launch Voice + Proctor Test"}
            </button>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              Log in as a candidate account to launch the candidate interview test room.
            </p>
          )}
        </div>

        <div className="card stack">
          <div className="round-title" style={{ marginTop: 0 }}>2. Gaze Calibration & Training Lab</div>
          <p className="muted small" style={{ margin: 0 }}>
            Calibrate center gaze for your camera angle, test eye/phone detection live, and export CSV for Colab training.
          </p>
          <Link className="btn ghost" to="/proctor-lab">
            Open Proctoring Calibration Lab
          </Link>
        </div>
      </div>

      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div className="round-title" style={{ marginTop: 0 }}>3. Backend & AI Service Status</div>
            <p className="muted small" style={{ margin: 0 }}>
              Verify Render API, MongoDB Atlas, and Python AI service connectivity.
            </p>
          </div>
          <button type="button" className="btn ghost small-btn" onClick={checkHealth}>
            Check /api/health
          </button>
        </div>
        {health && (
          <div className="chips" style={{ margin: 0 }}>
            <span className={`chip ${health.backend === "up" ? "ok" : "warn"}`}>Backend: {health.backend}</span>
            <span className={`chip ${health.db === "up" ? "ok" : "warn"}`}>DB: {health.db}</span>
            <span className={`chip ${health.ai === "up" ? "ok" : ""}`}>AI service: {health.ai}</span>
          </div>
        )}
      </div>

      {recentTests.length > 0 && (
        <div className="card stack">
          <div className="round-title" style={{ marginTop: 0 }}>4. Recent Test Mode Integrity Reports</div>
          {recentTests.map((t) => (
            <div className="history-row" key={t._id}>
              <div>
                <strong>{t.role}</strong>
                <div className="muted small">
                  {new Date(t.createdAt).toLocaleString()} · {t.status}
                </div>
              </div>
              <Link
                className="btn ghost small-btn"
                to={t.status === "completed" ? `/interview/${t._id}/report?test=1` : `/lobby/interview/${t._id}?test=1`}
              >
                {t.status === "completed" ? "Open Integrity & Report →" : "Resume Test →"}
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
