import dotenv from "dotenv";
dotenv.config({ path: new URL("./.env", import.meta.url), quiet: true });
import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { startRetentionScheduler } from "./services/retention.js";
import authRoutes from "./routes/auth.js";
import interviewRoutes from "./routes/interviews.js";
import jobRoutes from "./routes/jobs.js";
import applicationRoutes from "./routes/applications.js";

if (!process.env.JWT_SECRET) {
  console.error("FATAL: JWT_SECRET environment variable is missing.");
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.warn("[SECURITY] JWT_SECRET is shorter than 32 characters; rotate to a 32+ char random secret in production.");
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const configuredOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];
const isProd = process.env.NODE_ENV === "production";
if (isProd && configuredOrigins.length === 0) {
  console.warn("[SECURITY] FRONTEND_URL is not set in production; cross-origin browser requests will be rejected by CORS.");
}

app.use(
  cors({
    credentials: true,
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      const clean = origin.replace(/\/+$/, "");
      if (configuredOrigins.includes(clean)) return cb(null, true);
      if (!isProd && (DEV_ORIGINS.includes(clean) || configuredOrigins.length === 0)) {
        return cb(null, true);
      }
      return cb(null, false);
    },
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-SafeExamBrowser-RequestHash",
      "X-SafeExamBrowser-ConfigKeyHash",
      "X-Verity-Seb-Runtime",
    ],
  })
);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(self), microphone=(self), display-capture=(self), fullscreen=(self), geolocation=()"
  );
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  if (isProd || req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use(express.json({ limit: "10mb" }));
app.use("/api/auth", authRoutes);
app.use("/api/interviews", interviewRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/applications", applicationRoutes);

app.get("/api/health", async (req, res) => {
  const hasLlmKey = Boolean(process.env.LLM_API_KEY || process.env.GROQ_API_KEY);
  let ai = hasLlmKey ? "up" : "down";
  if (!hasLlmKey && process.env.AI_URL) {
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
    return res.status(413).json({ error: "File is too large (max 5 MB for documents, 10 MB for audio)." });
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({ error: status < 500 && err.message ? err.message : "Internal server error" });
});

if (process.env.MONGO_URI && process.env.VERITY_NO_LISTEN !== "1") {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => {
      console.log("Mongo connected");
      startRetentionScheduler();
    })
    .catch((e) => console.error("Mongo error:", e.message));
}

if (process.env.VERITY_NO_LISTEN !== "1") {
  app.listen(process.env.PORT || 5000, () => console.log("API running"));
}

export default app;