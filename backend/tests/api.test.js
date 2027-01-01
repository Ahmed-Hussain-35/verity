import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.VERITY_NO_LISTEN = "1";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test_secret_minimum_32_characters_long_verity";
process.env.FRONTEND_URL = "https://verity.example";
process.env.NODE_ENV = "production";

const [{ default: app }, { default: User }, { createTaskQueue }, storage] = await Promise.all([
  import("../server.js"),
  import("../models/User.js"),
  import("../services/queue.js"),
  import("../services/storage.js"),
]);

async function withServer(fn) {
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const addr = srv.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
}

test("API enforces security headers and strict CORS origin allowlist", async () => {
  await withServer(async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://verity.example" },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get("access-control-allow-origin"), "https://verity.example");
    assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
    assert.equal(allowed.headers.get("x-content-type-options"), "nosniff");
    assert.equal(allowed.headers.get("x-frame-options"), "DENY");

    const blocked = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://evil-attacker.example" },
    });
    assert.equal(blocked.status, 200);
    assert.equal(blocked.headers.get("access-control-allow-origin"), null);
  });
});

test("Protected endpoints reject missing and tampered tokens with 401", async () => {
  await withServer(async (baseUrl) => {
    for (const path of ["/api/auth/me", "/api/jobs/mine", "/api/applications/mine"]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401);
    }

    const forged = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    });
    assert.equal(forged.status, 401);
  });
});

test("HttpOnly cookie auth and role RBAC block cross-role access", async () => {
  const origFindById = User.findById;
  User.findById = () => ({
    select: () => ({
      lean: async () => ({
        _id: "507f1f77bcf86cd799439011",
        role: "candidate",
        tokenVersion: 0,
        name: "Candidate Test",
      }),
    }),
  });

  try {
    const token = jwt.sign(
      { id: "507f1f77bcf86cd799439011", role: "candidate", name: "Candidate Test", tv: 0 },
      process.env.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "1h" }
    );

    await withServer(async (baseUrl) => {
      // Candidate token in HttpOnly cookie attempting recruiter-only route -> 403 Forbidden
      const recruiterRoute = await fetch(`${baseUrl}/api/jobs/mine`, {
        headers: { Cookie: `verity_session=${encodeURIComponent(token)}` },
      });
      assert.equal(recruiterRoute.status, 403);

      // Valid candidate cookie on /api/interviews/run-code without CODE_SANDBOX_URL -> 503 cleanly (passed auth)
      const sandboxRes = await fetch(`${baseUrl}/api/interviews/run-code`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `verity_session=${encodeURIComponent(token)}`,
        },
        body: JSON.stringify({ language: "python", code: "print(1)" }),
      });
      assert.equal(sandboxRes.status, 503);
    });
  } finally {
    User.findById = origFindById;
  }
});

test("Task queue enforces concurrency cap and rejects overflow with 503", async () => {
  const enqueue = createTaskQueue({ concurrency: 1, maxQueued: 1 });
  let releaseFirst;
  const firstBlocker = new Promise((r) => {
    releaseFirst = r;
  });

  const p1 = enqueue(() => firstBlocker);
  const p2 = enqueue(async () => "second");
  await assert.rejects(() => enqueue(async () => "third"), (err) => err?.status === 503);

  releaseFirst("first");
  assert.equal(await p1, "first");
  assert.equal(await p2, "second");
});

test("Object storage gracefully reports unconfigured when S3 vars are absent", async () => {
  const prevBucket = process.env.S3_BUCKET;
  delete process.env.S3_BUCKET;
  try {
    assert.equal(storage.isObjectStorageConfigured(), false);
    assert.equal(await storage.putObject({ key: "k", buffer: Buffer.from("a") }), null);
  } finally {
    if (prevBucket !== undefined) process.env.S3_BUCKET = prevBucket;
  }
});
