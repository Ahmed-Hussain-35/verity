import "dotenv/config";
import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.js";
import interviewRoutes from "./routes/interviews.js";
import jobRoutes from "./routes/jobs.js";
import applicationRoutes from "./routes/applications.js";

const app = express();
app.set("trust proxy", 1);
const allowedOrigin = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.replace(/\/+$/, "")
  : "*";
app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: "10mb" }));
app.use("/api/auth", authRoutes);
app.use("/api/interviews", interviewRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/applications", applicationRoutes);

app.get("/api/health", async (req, res) => {
  let ai = "down";
  if (process.env.AI_URL) {
    try {
      const r = await fetch(`${process.env.AI_URL.replace(/\/+$/, "")}/health`, {
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) ai = "up";
    } catch {}
  }
  res.json({
    backend: "up",
    db: mongoose.connection.readyState === 1 ? "up" : "down",
    ai,
  });
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
});

// turns upload errors (file too large etc.) into JSON the frontend can show
app.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE")
    return res.status(413).json({ error: "File is too large. The limit is 5 MB." });
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || "Server error" });
});

if (process.env.MONGO_URI) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => console.log("Mongo connected"))
    .catch((e) => console.error("Mongo error:", e.message));
}

app.listen(process.env.PORT || 5000, () => console.log("API running"));