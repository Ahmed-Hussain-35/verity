import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import Topbar from "../components/Topbar";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import ApplyModal from "../components/ApplyModal";
import { useIsMobile } from "../utils/device";
import { usePageMeta } from "../utils/usePageMeta";

const ROUND_LABEL = { hr: "HR", technical: "Technical", behavioral: "Behavioral" };

export default function JobPublic() {
  const { idOrCode } = useParams();
  const { user } = useAuth();
  const { confirm, toast } = useUI();
  const isMobile = useIsMobile();
  const [job, setJob] = useState(null);
  const [myApp, setMyApp] = useState(null);
  const [showApply, setShowApply] = useState(false);
  const [error, setError] = useState("");

  usePageMeta({
    title: job ? `${job.title} at ${job.company} — Verity` : "Role Details — Verity",
    description: job
      ? `${job.company} is hiring ${job.title} (${job.location || "Remote"}, ${job.jobType}). ${String(job.description || "").slice(0, 140)}`
      : "Apply and complete an AI interview for open roles on Verity.",
    path: job ? `/jobs/${job._id}` : undefined,
    jsonLd: job
      ? {
          "@context": "https://schema.org",
          "@type": "JobPosting",
          title: job.title,
          description: job.description,
          datePosted: job.createdAt ? new Date(job.createdAt).toISOString().slice(0, 10) : undefined,
          validThrough: job.deadline ? new Date(job.deadline).toISOString() : undefined,
          employmentType: (job.jobType || "FULL_TIME").toUpperCase().replace("-", "_"),
          hiringOrganization: {
            "@type": "Organization",
            name: job.company,
            ...(job.companyWebsite ? { sameAs: job.companyWebsite } : {}),
          },
          jobLocation: {
            "@type": "Place",
            address: job.location || "Remote",
          },
        }
      : null,
  });

  useEffect(() => {
    setError("");
    setJob(null);
    setMyApp(null);
    api(`/api/jobs/public/${encodeURIComponent(idOrCode)}`)
      .then(setJob)
      .catch((e) => setError(e.message));
  }, [idOrCode]);

  const loadMine = () => {
    if (user?.role === "candidate" && job?._id) {
      api("/api/applications/mine")
        .then((apps) => setMyApp(apps.find((a) => a.job?._id === job._id) || null))
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadMine();
  }, [user?.role, job?._id]);

  if (error) {
    return (
      <div className="page">
        <div className="error">{error}</div>
        <Link className="btn ghost" to="/">Back to home</Link>
      </div>
    );
  }
  if (!job) return <p className="muted center">Loading job...</p>;

  function renderAction() {
    if (!user) {
      return (
        <Link className="btn" style={{ width: "100%" }} to={`/login?mode=register&next=/jobs/${job._id}`}>
          Sign up / Log in to apply →
        </Link>
      );
    }
    if (user.role !== "candidate") {
      return (
        <Link className="btn ghost" style={{ width: "100%" }} to="/dashboard">
          Manage in recruiter dashboard
        </Link>
      );
    }
    if (myApp?.status === "eligible") {
      if (isMobile) {
        return (
          <div className="stack">
            <div className="error" style={{ marginBottom: 0 }}>
              Eligible for interview. Switch to a desktop or laptop browser to start the proctored session.
            </div>
            {(!myApp.interviewProgress || myApp.interviewProgress.answeredCount === 0) && (
              <button
                type="button"
                className="btn ghost small-btn"
                onClick={async () => {
                  const ok = await confirm({
                    title: "Withdraw application?",
                    message: "Withdraw this submission so you can upload an updated resume.",
                    confirmText: "Withdraw",
                    danger: true,
                  });
                  if (!ok) return;
                  try {
                    await api(`/api/applications/${myApp._id}`, { method: "DELETE" });
                    toast("Application withdrawn — you can re-apply now.", "ok");
                    setMyApp(null);
                  } catch (err) {
                    toast(err.message, "error");
                  }
                }}
              >
                Withdraw / change résumé
              </button>
            )}
          </div>
        );
      }
      return (
        <div className="stack">
          <Link className="btn" style={{ width: "100%" }} to={`/lobby/${myApp._id}`}>
            Start interview →
          </Link>
          {(!myApp.interviewProgress || myApp.interviewProgress.answeredCount === 0) && (
            <button
              type="button"
              className="btn ghost small-btn"
              onClick={async () => {
                const ok = await confirm({
                  title: "Withdraw application?",
                  message: "Withdraw this submission so you can upload an updated resume.",
                  confirmText: "Withdraw",
                  danger: true,
                });
                if (!ok) return;
                try {
                  await api(`/api/applications/${myApp._id}`, { method: "DELETE" });
                  toast("Application withdrawn — you can re-apply now.", "ok");
                  setMyApp(null);
                } catch (err) {
                  toast(err.message, "error");
                }
              }}
            >
              Withdraw / change résumé
            </button>
          )}
        </div>
      );
    }
    if (myApp && myApp.status !== "resume_rejected") {
      if (myApp.status === "shortlisted") {
        return (
          <div className="ok-box stack" style={{ margin: 0 }}>
            <strong>{job.company} shortlisted you for this role</strong>
            {myApp.decision?.candidateMessage && (
              <p className="small" style={{ margin: 0 }}>{myApp.decision.candidateMessage}</p>
            )}
            {myApp.decision?.contactEmail && (
              <a
                className="btn small-btn"
                href={`mailto:${encodeURIComponent(myApp.decision.contactEmail)}?subject=${encodeURIComponent(`Next steps: ${job.title}`)}`}
              >
                Contact {myApp.decision.contactEmail}
              </a>
            )}
          </div>
        );
      }
      if (myApp.status === "rejected") {
        return (
          <div className="stat-box stack" style={{ margin: 0 }}>
            <span className="chip warn">Not selected</span>
            {myApp.decision?.candidateMessage && (
              <p className="muted small" style={{ margin: 0 }}>{myApp.decision.candidateMessage}</p>
            )}
          </div>
        );
      }
      return <span className="chip accent">Under recruiter review</span>;
    }
    return (
      <button className="btn" style={{ width: "100%" }} onClick={() => setShowApply(true)}>
        {myApp?.status === "resume_rejected" ? "Apply with updated résumé" : "Apply now →"}
      </button>
    );
  }

  return (
    <div className={user ? "page page-wide" : "landing-shell"}>
      {!user && <PublicNav />}
      <div className={user ? "" : "page page-wide"}>
        {user && <Topbar />}

        <div className="job-detail-grid fade-in">
          <div className="card glass-card stack">
            <Link className="muted small" to={user ? "/dashboard" : "/roles"}>
              ← Back to {user ? "dashboard" : "open roles"}
            </Link>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h1 style={{ margin: "0 0 6px" }}>{job.title}</h1>
                <div className="muted">
                  {job.company} · {job.location} · {job.jobType}
                </div>
                <div className="chips" style={{ margin: "8px 0 0" }}>
                  {job.companyVerified ? (
                    <span className="chip accent">Work Domain ({job.companyDomain})</span>
                  ) : (
                    <span className="chip">Personal Email</span>
                  )}
                  {job.companyWebsite && (
                    <a
                      className="chip accent"
                      href={job.companyWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Company website ↗
                    </a>
                  )}
                </div>
              </div>
              {job.joinCode && <span className="chip accent">Code: {job.joinCode}</span>}
            </div>

            <div>
              <div className="round-title" style={{ marginTop: 4 }}>Job description</div>
              <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{job.description}</p>
            </div>

            {job.responsibilities && (
              <div>
                <div className="round-title">Responsibilities</div>
                <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{job.responsibilities}</p>
              </div>
            )}

            {job.requirements && (
              <div>
                <div className="round-title">Requirements</div>
                <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{job.requirements}</p>
              </div>
            )}

            <div>
              <div className="round-title">Required skills</div>
              <div className="chips" style={{ margin: "8px 0 0" }}>
                {(job.skills || []).map((s) => (
                  <span className="chip" key={s}>{s}</span>
                ))}
              </div>
            </div>
          </div>

          <aside className="card glass-card job-summary-card stack">
            <div className="round-title" style={{ marginTop: 0 }}>Job summary</div>
            <div className="summary-rows">
              <div>
                <span>Company</span>
                <strong>
                  {job.company} {job.companyVerified ? "✓" : ""}
                </strong>
              </div>
              <div><span>Location</span><strong>{job.location}</strong></div>
              <div><span>Job type</span><strong>{job.jobType}</strong></div>
              <div><span>Experience</span><strong>{job.experience}</strong></div>
              {job.atsCutoff != null && <div><span>Match cutoff</span><strong>{job.atsCutoff}%</strong></div>}
              {job.minCgpa != null && <div><span>Min CGPA</span><strong>{job.minCgpa}</strong></div>}
              {job.salary && <div><span>Compensation</span><strong>{job.salary}</strong></div>}
              {job.openings > 1 && <div><span>Openings</span><strong>{job.openings}</strong></div>}
              {job.deadline && (
                <div><span>Apply by</span><strong>{new Date(job.deadline).toLocaleDateString()}</strong></div>
              )}
              <div>
                <span>Rounds</span>
                <strong>{(job.interview?.rounds || []).map((r) => ROUND_LABEL[r] || r).join(" · ")}</strong>
              </div>
            </div>

            <div style={{ marginTop: 6 }}>{renderAction()}</div>
          </aside>
        </div>

        {showApply && (
          <ApplyModal
            job={job}
            onClose={() => {
              setShowApply(false);
              loadMine();
            }}
          />
        )}
      </div>
      {!user && <PublicFooter />}
    </div>
  );
}
