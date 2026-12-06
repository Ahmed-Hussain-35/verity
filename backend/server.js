import "dotenv/config";
import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.js";
import interviewRoutes from "./routes/interviews.js";
import jobRoutes from "./routes/jobs.js";

const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || "*" }));
app.use(express.json({ limit: "10mb" }));
app.use("/api/auth", authRoutes);
app.use("/api/interviews", interviewRoutes);
app.use("/api/jobs", jobRoutes);

app.get("/api/health", async (req, res) => {
  let ai = "down";
  try {
    const r = await fetch(`${process.env.AI_URL}/health`);
    if (r.ok) ai = "up";
  } catch {}
  res.json({
    backend: "up",
    db: mongoose.connection.readyState === 1 ? "up" : "down",
    ai,
  });
});

if (process.env.MONGO_URI) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => console.log("Mongo connected"))
    .catch((e) => console.error("Mongo error:", e.message));
}

app.listen(process.env.PORT || 5000, () => console.log("API running"));