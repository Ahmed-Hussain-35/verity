import Application from "../models/Application.js";
import Interview from "../models/Interview.js";

export function getRetentionDays() {
  const n = Number(process.env.RETENTION_DAYS);
  return Number.isFinite(n) && n >= 7 ? Math.min(3650, Math.round(n)) : 90;
}

export async function purgeExpiredBlobs(now = new Date()) {
  const days = getRetentionDays();
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const [ivRes, appRes] = await Promise.all([
    Interview.updateMany(
      {
        status: "completed",
        updatedAt: { $lt: cutoff },
        "proctoring.snapshots.0": { $exists: true },
      },
      { $set: { "proctoring.snapshots": [] } }
    ),
    Application.updateMany(
      {
        status: { $in: ["resume_rejected", "rejected"] },
        updatedAt: { $lt: cutoff },
        "resumeFile.data": { $exists: true },
      },
      { $unset: { "resumeFile.data": 1 } }
    ),
  ]);

  return {
    retentionDays: days,
    cutoff,
    interviewsCleared: ivRes?.modifiedCount || 0,
    applicationsCleared: appRes?.modifiedCount || 0,
  };
}

export function startRetentionScheduler() {
  const run = () => {
    purgeExpiredBlobs()
      .then((r) => {
        if (r.interviewsCleared || r.applicationsCleared) {
          console.log(
            `[RETENTION] Purged snapshots (${r.interviewsCleared}) and old rejected resumes (${r.applicationsCleared}) older than ${r.retentionDays}d`
          );
        }
      })
      .catch((e) => console.error("[RETENTION] Cleanup error:", e.message));
  };

  setTimeout(run, 60 * 1000).unref();
  setInterval(run, 12 * 60 * 60 * 1000).unref();
}
