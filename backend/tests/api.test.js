import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.VERITY_NO_LISTEN = "1";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test_secret_minimum_32_characters_long_verity";
process.env.FRONTEND_URL = "https://verity.example";
process.env.NODE_ENV = "production";

const [
  { default: app },
  { default: User },
  { createTaskQueue },
  storage,
  seb,
  { evaluateCompanyTrust },
  { checkLiveProctorEligibility },
  llm,
] = await Promise.all([
  import("../server.js"),
  import("../models/User.js"),
  import("../services/queue.js"),
  import("../services/storage.js"),
  import("../utils/seb.js"),
  import("../routes/jobs.js"),
  import("../routes/interviews.js"),
  import("../services/llm.js"),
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

test("SEB config plist enables kiosk lock & media capture and seb-launch validates tickets", async () => {
  const xml = seb.buildSebConfigXml({ startUrl: "https://verity.example/seb-handoff?code=abc", examKey: "k1" });
  assert.match(xml, /<key>allowSwitchToApplications<\/key>\s*<false\/>/);
  assert.match(xml, /<key>allowVirtualMachine<\/key>\s*<false\/>/);
  assert.match(xml, /<key>allowAudioCapture<\/key>\s*<true\/>/);
  assert.match(xml, /<key>allowVideoCapture<\/key>\s*<true\/>/);
  assert.match(xml, /<key>URLFilterEnable<\/key>\s*<false\/>/);

  await withServer(async (baseUrl) => {
    const missing = await fetch(`${baseUrl}/api/jobs/507f1f77bcf86cd799439011/seb-launch`);
    assert.equal(missing.status, 401);
    const bad = await fetch(`${baseUrl}/api/jobs/507f1f77bcf86cd799439011/seb-launch?t=forged.jwt.token`);
    assert.equal(bad.status, 401);
  });
});

test("SEB handoff exchange rejects standard browsers, works once inside SEB, and blocks replay", async () => {
  const origFindById = User.findById;
  User.findById = () => ({
    select: async () => ({
      _id: "507f1f77bcf86cd799439011",
      role: "candidate",
      name: "SEB Candidate",
      email: "seb@verity.example",
      tokenVersion: 0,
      emailVerified: true,
    }),
  });

  try {
    const code = jwt.sign(
      {
        typ: "seb_handoff",
        userId: "507f1f77bcf86cd799439011",
        next: "/lobby/507f1f77bcf86cd799439022",
        jti: "seb_jti_unique_test_1",
      },
      process.env.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "10m" }
    );

    await withServer(async (baseUrl) => {
      // Standard browser User-Agent must be blocked (403)
      const chromeTry = await fetch(`${baseUrl}/api/auth/seb-exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/125.0" },
        body: JSON.stringify({ code }),
      });
      assert.equal(chromeTry.status, 403);

      // Inside SEB succeeds once and sets session cookie + returns redirect path
      const sebOk = await fetch(`${baseUrl}/api/auth/seb-exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 SEB/3.7" },
        body: JSON.stringify({ code }),
      });
      assert.equal(sebOk.status, 200);
      const body = await sebOk.json();
      assert.equal(body.next, "/lobby/507f1f77bcf86cd799439022");
      assert.ok(body.token);
      assert.match(sebOk.headers.get("set-cookie") || "", /verity_session=/);

      // Replaying the same single-use SEB ticket must fail (401)
      const replay = await fetch(`${baseUrl}/api/auth/seb-exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 SEB/3.7" },
        body: JSON.stringify({ code }),
      });
      assert.equal(replay.status, 401);
    });
  } finally {
    User.findById = origFindById;
  }
});

test("evaluateCompanyTrust refuses companyVerified when recruiter email is unverified", () => {
  const unverified = evaluateCompanyTrust(
    { email: "founder@acme-robotics.io", emailVerified: false },
    "Acme Robotics"
  );
  assert.equal(unverified.companyVerified, false);

  const verified = evaluateCompanyTrust(
    { email: "founder@acme-robotics.io", emailVerified: true },
    "Acme Robotics"
  );
  assert.equal(verified.companyVerified, true);
  assert.equal(verified.companyDomain, "acme-robotics.io");
});

test("inspectSebRequest flags UA-only spoofing and enforces runtime/header attestation in strict mode", () => {
  const prev = process.env.STRICT_SEB_ATTESTATION;
  try {
    process.env.STRICT_SEB_ATTESTATION = "true";
    const uaOnly = seb.inspectSebRequest({ headers: { "user-agent": "Mozilla/5.0 SEB/3.7" } });
    assert.equal(uaOnly.uaIsSeb, true);
    assert.equal(uaOnly.spoofSuspected, true);
    assert.equal(uaOnly.isSeb, false);

    const attested = seb.inspectSebRequest({
      headers: { "user-agent": "Mozilla/5.0 SEB/3.7", "x-verity-seb-runtime": "1" },
    });
    assert.equal(attested.corroborated, true);
    assert.equal(attested.spoofSuspected, false);
    assert.equal(attested.isSeb, true);
  } finally {
    if (prev === undefined) delete process.env.STRICT_SEB_ATTESTATION;
    else process.env.STRICT_SEB_ATTESTATION = prev;
  }
});

test("checkLiveProctorEligibility blocks stale proctoring heartbeats over 35s", () => {
  const baseInterview = {
    isPractice: false,
    proctoring: {
      enabled: true,
      calibrated: true,
      snapshots: [{ kind: "baseline" }],
      events: [],
    },
    liveState: { fullscreenOk: true, lastHeartbeatAt: new Date(Date.now() - 55000) },
  };
  const staleMsg = checkLiveProctorEligibility(baseInterview, { headers: {} });
  assert.match(staleMsg || "", /proctoring heartbeat is required/i);

  const freshMsg = checkLiveProctorEligibility(
    { ...baseInterview, liveState: { fullscreenOk: true, lastHeartbeatAt: new Date() } },
    { headers: {} }
  );
  assert.equal(freshMsg, null);
});

test("chatJSON fails over automatically from primary 429 to secondary fallback model", async () => {
  const origFetch = globalThis.fetch;
  const prevKey = process.env.LLM_API_KEY;
  const prevModel = process.env.LLM_MODEL;
  const prevFallback = process.env.LLM_FALLBACK_MODEL;
  process.env.LLM_API_KEY = "test_key_failover";
  process.env.LLM_MODEL = "primary-model";
  process.env.LLM_FALLBACK_MODEL = "backup-model";

  const seenModels = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    seenModels.push(body.model);
    if (body.model === "primary-model") {
      return new Response("rate limited", { status: 429 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ok: true, model: body.model }) } }] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const out = await llm.chatJSON({ system: "sys", user: "hi", temperature: 0 });
    assert.deepEqual(out, { ok: true, model: "backup-model" });
    assert.equal(seenModels.includes("primary-model"), true);
    assert.equal(seenModels.includes("backup-model"), true);
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey === undefined) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = prevKey;
    if (prevModel === undefined) delete process.env.LLM_MODEL;
    else process.env.LLM_MODEL = prevModel;
    if (prevFallback === undefined) delete process.env.LLM_FALLBACK_MODEL;
    else process.env.LLM_FALLBACK_MODEL = prevFallback;
  }
});
