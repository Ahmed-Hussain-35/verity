import { useEffect, useRef, useState } from "react";
import VoiceMesh from "./VoiceMesh";
import ScoreRing from "./ScoreRing";
import SlidingTabs from "./SlidingTabs";

const SCENES = [
  { id: "profile", label: "01 · Profile & Skills" },
  { id: "jobs", label: "02 · Browse & Apply" },
  { id: "room", label: "03 · Voice AI Room" },
  { id: "feedback", label: "04 · Feedback Scorecard" },
];

const BEATS = [
  { scene: 0, cursor: { x: "68%", y: "26%" }, click: true, highlight: "profile-save", typed: "" },
  { scene: 1, cursor: { x: "38%", y: "18%" }, click: false, highlight: "job-search", typed: "Frontend Developer" },
  { scene: 1, cursor: { x: "22%", y: "66%" }, click: true, highlight: "job-card-0", typed: "Frontend Developer" },
  { scene: 2, cursor: { x: "72%", y: "34%" }, click: false, highlight: "room-voice", typed: "We cut p95 latency 42% using edge Redis caching and pooled workers." },
  { scene: 2, cursor: { x: "76%", y: "78%" }, click: true, highlight: "room-voice", typed: "We cut p95 latency 42% using edge Redis caching and pooled workers." },
  { scene: 3, cursor: { x: "30%", y: "48%" }, click: true, highlight: "score-rings", typed: "" },
];

export default function WalkthroughStage() {
  const [beatIdx, setBeatIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [manual, setManual] = useState(false);
  const [typedLen, setTypedLen] = useState(0);
  const frameRef = useRef(null);

  const beat = BEATS[beatIdx];
  const active = SCENES[beat.scene];

  useEffect(() => {
    setTypedLen(0);
    if (!beat.typed) return;
    let i = 0;
    const typeTimer = setInterval(() => {
      i += 2;
      setTypedLen(Math.min(i, beat.typed.length));
      if (i >= beat.typed.length) clearInterval(typeTimer);
    }, 38);
    return () => clearInterval(typeTimer);
  }, [beatIdx, beat.typed]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setBeatIdx((b) => (b + 1) % BEATS.length);
    }, 2400);
    return () => clearInterval(timer);
  }, [playing]);

  // Apple-style subtle scroll-scrub linkage when #how-it-works passes across viewport
  useEffect(() => {
    if (manual) return;
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const el = frameRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || 900;
        if (rect.top < vh * 0.72 && rect.bottom > vh * 0.25) {
          const progress = Math.max(0, Math.min(0.99, (vh * 0.72 - rect.top) / (vh * 0.48 + rect.height * 0.5)));
          const mappedBeat = Math.min(BEATS.length - 1, Math.floor(progress * BEATS.length));
          setBeatIdx((curr) => (curr !== mappedBeat && !playing ? mappedBeat : curr));
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, [manual, playing]);

  function selectScene(sceneId) {
    const sceneIdx = SCENES.findIndex((s) => s.id === sceneId);
    const firstBeat = BEATS.findIndex((b) => b.scene === sceneIdx);
    setBeatIdx(firstBeat >= 0 ? firstBeat : 0);
    setManual(true);
    setPlaying(false);
  }

  const typedText = beat.typed ? beat.typed.slice(0, typedLen) : "";

  return (
    <section ref={frameRef} className="studio-frame" aria-label="Interactive Verity product walkthrough">
      <div className="studio-toolbar">
        <div className="studio-dots" aria-hidden="true">
          <span /><span /><span />
        </div>

        <SlidingTabs
          tabs={SCENES}
          active={active.id}
          onChange={selectScene}
          className="walkthrough-tabs"
        />

        <button
          type="button"
          className="btn ghost small-btn"
          onClick={() => {
            setManual(false);
            setPlaying((p) => !p);
          }}
        >
          {playing ? "Pause demo" : "Play demo"}
        </button>
      </div>

      <div className="studio-body walkthrough-stage-body">
        {playing && (
          <div
            className="walkthrough-cursor"
            style={{ left: beat.cursor.x, top: beat.cursor.y }}
            aria-hidden="true"
          >
            {beat.click && <span key={beatIdx} className="walkthrough-cursor-ripple" />}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="#111827" stroke="#ffffff" strokeWidth="1.6">
              <path d="M5 3l14 9-6.5 1.8L9.5 20z" />
            </svg>
          </div>
        )}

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
              <span className={`chip ok ${beat.highlight === "profile-save" ? "walkthrough-demo-target-active" : ""}`}>
                ✓ Résumé &amp; Skills Synced
              </span>
            </div>
            <div className="chips" style={{ margin: 0 }}>
              <span className="chip">React</span>
              <span className="chip">Node.js</span>
              <span className="chip">MongoDB</span>
              <span className="chip">TypeScript</span>
              <span className="chip">System Design</span>
              <span className="chip accent">10/10 skills extracted</span>
            </div>
            <div className="telemetry-preview">
              <div><span>Default Résumé</span><strong>resume_2026.pdf · Verified</strong></div>
              <div><span>ATS Cutoff Check</span><strong>Auto-runs on every application</strong></div>
            </div>
          </div>
        )}

        {active.id === "jobs" && (
          <div className="stack fade-in" style={{ gap: 14 }}>
            <div
              className={`row ${beat.highlight === "job-search" ? "walkthrough-demo-target-active" : ""}`}
              style={{
                padding: "8px 14px",
                borderRadius: 10,
                border: "1px solid var(--border)",
                background: "var(--card-flat)",
                justifyContent: "space-between",
              }}
            >
              <span className="small" style={{ color: "var(--text)", fontFamily: "var(--mono)" }}>
                🔍 {typedText || "Search open roles or VRT-XXXX..."}
                {beat.highlight === "job-search" && <span style={{ color: "var(--accent)" }}>|</span>}
              </span>
              <span className="chip accent">3 matching roles</span>
            </div>

            <div className="showcase-grid">
              {[
                { title: "Frontend Developer", co: "Verity Labs", code: "VL", loc: "Remote · Full-time", tags: ["React", "TypeScript"] },
                { title: "Backend Engineer", co: "CloudScale", code: "CS", loc: "Bengaluru · Full-time", tags: ["Node.js", "Redis"] },
                { title: "Full-Stack Intern", co: "Apex Systems", code: "AS", loc: "Hyderabad · Internship", tags: ["MERN", "REST"] },
              ].map((j, idx) => (
                <div
                  className={`job-card-link ${beat.highlight === `job-card-${idx}` ? "walkthrough-demo-target-active" : ""}`}
                  key={j.title}
                  style={{ padding: 16 }}
                >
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
                    <span style={{ color: idx === 0 ? "var(--accent)" : undefined, fontWeight: idx === 0 ? 600 : 400 }}>
                      {idx === 0 && beat.highlight === "job-card-0" ? "Starting room →" : "Apply →"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {active.id === "room" && (
          <div className="stack fade-in" style={{ gap: 14 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="chip accent">Live Voice Interview · Technical Round</span>
              <span className="timer-pill">18:42</span>
            </div>
            <div className="interview-split-stage" style={{ gap: 14 }}>
              <div className="stage-tile" style={{ minHeight: 168, padding: 16, background: "#ffffff", borderColor: "var(--border)" }}>
                <div className="stage-tile-head">
                  <span className="kicker">Verity AI</span>
                  <span className="chip ok">Listening</span>
                </div>
                <VoiceMesh />
              </div>
              <div className="stage-tile" style={{ minHeight: 168, padding: 16, background: "#ffffff", borderColor: "var(--border)" }}>
                <div className="stage-tile-head">
                  <span className="kicker">Live Transcript</span>
                  <span className="chip ok">Gaze Centered</span>
                </div>
                <div className="answer-box" style={{ width: "100%", margin: 0, fontSize: "0.84rem" }}>
                  "{typedText || "Listening to candidate..."}"
                </div>
              </div>
            </div>
          </div>
        )}

        {active.id === "feedback" && (
          <div className="studio-match-grid fade-in">
            <div className={`studio-rings ${beat.highlight === "score-rings" ? "walkthrough-demo-target-active" : ""}`}>
              <ScoreRing value={4.6} max={5} suffix="/5" label="Overall" size={82} />
              <ScoreRing value={92} max={100} label="ATS Match" size={82} />
            </div>
            <div className="stack" style={{ gap: 10 }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span className="chip ok">Strong Hire Signal</span>
                <span className="tag">Snapshots &amp; CSV Ready</span>
              </div>
              <div className="telemetry-preview">
                <div><span>Technical Depth</span><strong>4.7 / 5</strong></div>
                <div><span>Clarity &amp; Confidence</span><strong>4.5 / 5</strong></div>
                <div><span>Integrity Risk Score</span><strong>0 / 100 · Verified</strong></div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
