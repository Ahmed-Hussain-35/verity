import { useEffect, useState } from "react";
import VoiceMesh from "./VoiceMesh";
import ScoreRing from "./ScoreRing";

const SCENES = [
  { id: "profile", label: "01 · Profile & Skills", url: "verity.app/profile" },
  { id: "jobs", label: "02 · Available Jobs", url: "verity.app/roles" },
  { id: "room", label: "03 · Voice AI Room", url: "verity.app/interview" },
  { id: "feedback", label: "04 · Feedback Scorecard", url: "verity.app/report" },
];

export default function WalkthroughStage() {
  const [sceneIdx, setSceneIdx] = useState(2);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setSceneIdx((i) => (i + 1) % SCENES.length), 3600);
    return () => clearInterval(t);
  }, [playing]);

  const active = SCENES[sceneIdx];

  return (
    <section className="studio-frame" aria-label="Interactive Verity product walkthrough">
      <div className="studio-toolbar">
        <div className="studio-dots" aria-hidden="true">
          <span /><span /><span />
        </div>

        <div className="tab-strip" style={{ marginBottom: 0 }}>
          {SCENES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              className={`tab-btn ${sceneIdx === idx ? "active" : ""}`}
              onClick={() => {
                setSceneIdx(idx);
                setPlaying(false);
              }}
            >
              {s.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn ghost small-btn"
          onClick={() => setPlaying((p) => !p)}
        >
          {playing ? "Pause" : "Play demo"}
        </button>
      </div>

      <div className="studio-body walkthrough-stage-body">
        {active.id === "profile" && (
          <div className="stack fade-in" style={{ gap: 16 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div className="row" style={{ alignItems: "center", gap: 12 }}>
                <div className="profile-avatar-lg" style={{ width: 46, height: 46, fontSize: "1rem" }}>AH</div>
                <div>
                  <strong style={{ display: "block" }}>Candidate Profile</strong>
                  <span className="muted small">Full-Stack Engineer · Saved Résumé Ready</span>
                </div>
              </div>
              <span className="chip ok">Profile Saved</span>
            </div>
            <div className="chips" style={{ margin: 0 }}>
              <span className="chip">React</span>
              <span className="chip">Node.js</span>
              <span className="chip">MongoDB</span>
              <span className="chip">TypeScript</span>
              <span className="chip">System Design</span>
              <span className="chip accent">10/10 skills verified</span>
            </div>
            <div className="telemetry-preview">
              <div><span>Default Résumé</span><strong>resume_2026.pdf · Attached</strong></div>
              <div><span>Social Links</span><strong>GitHub · LinkedIn · Portfolio</strong></div>
            </div>
          </div>
        )}

        {active.id === "jobs" && (
          <div className="showcase-grid fade-in">
            {[
              { title: "Frontend Developer", co: "Verity Labs", code: "VL", loc: "Remote · Full-time", tags: ["React", "TypeScript"] },
              { title: "Backend Engineer", co: "CloudScale", code: "CS", loc: "Bengaluru · Full-time", tags: ["Node.js", "Redis"] },
              { title: "Full-Stack Intern", co: "Apex Systems", code: "AS", loc: "Hyderabad · Internship", tags: ["MERN", "REST"] },
            ].map((j) => (
              <div className="job-card-link" key={j.title} style={{ padding: 16 }}>
                <div className="job-card-head">
                  <div>
                    <strong style={{ display: "block" }}>{j.title}</strong>
                    <span className="muted small">{j.co}</span>
                  </div>
                  <span className="company-monogram">{j.code}</span>
                </div>
                <div className="chips" style={{ margin: 0 }}>
                  {j.tags.map((t) => <span className="tag" key={t}>{t}</span>)}
                </div>
                <div className="job-card-foot" style={{ paddingTop: 8 }}>
                  <span>{j.loc}</span>
                  <span>Apply →</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {active.id === "room" && (
          <div className="stack fade-in" style={{ gap: 14 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="chip accent">Interview Practice: JavaScript Developer</span>
              <span className="timer-pill">18:42</span>
            </div>
            <div className="interview-split-stage" style={{ gap: 14 }}>
              <div className="stage-tile" style={{ minHeight: 165, padding: 16 }}>
                <div className="stage-tile-head">
                  <span className="kicker">Verity AI</span>
                  <span className="chip accent">Speaking</span>
                </div>
                <VoiceMesh />
              </div>
              <div className="stage-tile" style={{ minHeight: 165, padding: 16 }}>
                <div className="stage-tile-head">
                  <span className="kicker">Candidate</span>
                  <span className="chip ok">Gaze: Centered</span>
                </div>
                <div className="telemetry-preview" style={{ width: "100%" }}>
                  <div><span>Fullscreen Lockdown</span><strong>Active</strong></div>
                  <div><span>Camera &amp; Mic</span><strong>Live</strong></div>
                  <div><span>Integrity Flags</span><strong>0 violations</strong></div>
                </div>
              </div>
            </div>
          </div>
        )}

        {active.id === "feedback" && (
          <div className="studio-match-grid fade-in">
            <div className="studio-rings">
              <ScoreRing value={4.6} max={5} suffix="/5" label="Overall" size={82} />
              <ScoreRing value={92} max={100} label="ATS Match" size={82} />
            </div>
            <div className="stack" style={{ gap: 10 }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span className="chip ok">Strong Performance</span>
                <span className="tag">CSV &amp; PDF Ready</span>
              </div>
              <div className="telemetry-preview">
                <div><span>Technical Skills</span><strong>4.7 / 5</strong></div>
                <div><span>Clarity &amp; Confidence</span><strong>4.5 / 5</strong></div>
                <div><span>Integrity Risk Score</span><strong>0 / 100</strong></div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
