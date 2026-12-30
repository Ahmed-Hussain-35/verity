import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import User from "../models/User.js";

const ARGON_MEMORY_KIB = 19456; // 19 MiB
const ARGON_PASSES = 2;
const ARGON_PARALLELISM = 1;

export async function hashPassword(plain) {
  const secret = String(plain);
  const salt = crypto.randomBytes(16);
  if (typeof crypto.argon2 === "function") {
    const derived = await new Promise((resolve, reject) => {
      crypto.argon2(
        "argon2id",
        {
          message: secret,
          nonce: salt,
          memory: ARGON_MEMORY_KIB,
          passes: ARGON_PASSES,
          parallelism: ARGON_PARALLELISM,
          tagLength: 32,
        },
        (err, buf) => (err ? reject(err) : resolve(buf))
      );
    });
    return `$argon2id$m=${ARGON_MEMORY_KIB},t=${ARGON_PASSES},p=${ARGON_PARALLELISM}$${salt.toString("base64")}$${derived.toString("base64")}`;
  }
  // Fallback on Node < 24.7: scrypt memory-hard KDF (32 MiB)
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(secret, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, buf) =>
      err ? reject(err) : resolve(buf)
    );
  });
  return `$scrypt$N=32768,r=8,p=1$${salt.toString("base64")}$${derived.toString("base64")}`;
}

export async function verifyPassword(stored, plain) {
  if (!stored || typeof plain !== "string") return false;
  if (stored.startsWith("$argon2id$")) {
    if (typeof crypto.argon2 !== "function") return false;
    const parts = stored.split("$");
    if (parts.length !== 5) return false;
    const params = Object.fromEntries(parts[2].split(",").map((kv) => kv.split("=")));
    const memory = Number(params.m) || ARGON_MEMORY_KIB;
    const passes = Number(params.t) || ARGON_PASSES;
    const parallelism = Number(params.p) || ARGON_PARALLELISM;
    const salt = Buffer.from(parts[3], "base64");
    const expected = Buffer.from(parts[4], "base64");
    const derived = await new Promise((resolve, reject) => {
      crypto.argon2(
        "argon2id",
        {
          message: plain,
          nonce: salt,
          memory,
          passes,
          parallelism,
          tagLength: expected.length,
        },
        (err, buf) => (err ? reject(err) : resolve(buf))
      );
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }
  if (stored.startsWith("$scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 5) return false;
    const params = Object.fromEntries(parts[2].split(",").map((kv) => kv.split("=")));
    const N = Number(params.N) || 32768;
    const r = Number(params.r) || 8;
    const p = Number(params.p) || 1;
    const salt = Buffer.from(parts[3], "base64");
    const expected = Buffer.from(parts[4], "base64");
    const derived = await new Promise((resolve, reject) => {
      crypto.scrypt(plain, salt, expected.length, { N, r, p, maxmem: 64 * 1024 * 1024 }, (err, buf) =>
        err ? reject(err) : resolve(buf)
      );
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }
  // Legacy bcryptjs hash ($2a$, $2b$, $2y$)
  return bcrypt.compare(plain, stored);
}

export function needsPasswordUpgrade(stored) {
  if (!stored) return false;
  if (typeof crypto.argon2 === "function") return !stored.startsWith("$argon2id$");
  return !stored.startsWith("$scrypt$");
}

export function sanitizeFilename(name, fallback = "file") {
  const cleaned = String(name || fallback)
    .replace(/[\r\n\0"\\/;]/g, "_")
    .replace(/\.\.+/g, ".")
    .trim();
  return (cleaned || fallback).slice(0, 120);
}

export function safeErrorMessage(err, fallback = "Something went wrong. Please try again.") {
  if (err?.status && err.status >= 400 && err.status < 500 && err.message) {
    return String(err.message);
  }
  return fallback;
}

export function auditLog(event, meta = {}) {
  const payload = {
    ts: new Date().toISOString(),
    event,
    ...(meta.userId ? { userId: String(meta.userId) } : {}),
    ...(meta.role ? { role: meta.role } : {}),
    ...(meta.ip ? { ip: meta.ip } : {}),
    ...(meta.detail ? { detail: String(meta.detail).slice(0, 200) } : {}),
  };
  console.info("[SECURITY_AUDIT]", JSON.stringify(payload));
}

const DAILY_LIMITS = {
  llm: Number(process.env.DAILY_AI_LLM_LIMIT) || 120,
  audio: Number(process.env.DAILY_AI_AUDIO_LIMIT) || 100,
};

export async function consumeDailyAiQuota(userId, kind = "llm") {
  if (!userId) return;
  const today = new Date().toISOString().slice(0, 10);
  const max = DAILY_LIMITS[kind] || 80;
  const field = kind === "audio" ? "aiUsage.audioCount" : "aiUsage.llmCount";

  // Reset daily counter cleanly when calendar day rolls over
  await User.updateOne(
    { _id: userId, "aiUsage.day": { $ne: today } },
    { $set: { "aiUsage.day": today, "aiUsage.llmCount": 0, "aiUsage.audioCount": 0 } }
  );

  const updated = await User.findOneAndUpdate(
    { _id: userId, "aiUsage.day": today, [field]: { $lt: max } },
    { $inc: { [field]: 1 } },
    { new: true, select: "aiUsage" }
  ).lean();

  if (!updated) {
    const err = new Error(
      "Daily AI usage quota reached for your account. Please try again tomorrow."
    );
    err.status = 429;
    throw err;
  }
}
