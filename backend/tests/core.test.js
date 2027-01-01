import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { hashPassword, safeErrorMessage, sanitizeFilename, verifyPassword } from "../utils/security.js";
import { buildSebConfigXml, computeSebConfigKeyHash, inspectSebRequest } from "../utils/seb.js";
import { buildSitemapXml } from "../utils/seo.js";
import { getRetentionDays } from "../services/retention.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { detectResumeMime } from "../services/resume.js";

test("password hashing verifies valid passwords and rejects wrong ones", async () => {
  const hash = await hashPassword("Str0ngPass!2027");
  assert.equal(await verifyPassword(hash, "Str0ngPass!2027"), true);
  assert.equal(await verifyPassword(hash, "WrongPassword"), false);
});

test("sanitizeFilename blocks path traversal and preserves extension", () => {
  const out = sanitizeFilename("../../../etc/passwd.pdf", "fallback.pdf");
  assert.equal(out.includes(".."), false);
  assert.equal(out.includes("/"), false);
  assert.equal(out.endsWith(".pdf"), true);
});

test("safeErrorMessage hides raw internal database errors in production", () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const msg = safeErrorMessage(new Error("MongoServerError: E11000 duplicate key"), "Fallback error");
    assert.equal(msg, "Fallback error");
  } finally {
    process.env.NODE_ENV = prev;
  }
});

test("SEB config XML escapes special characters and hash matches headers", () => {
  const hash = computeSebConfigKeyHash({ startUrl: "https://example.com/lobby/1", examKey: "k1" });
  const xml = buildSebConfigXml({ startUrl: "https://example.com/lobby/1?a=1&b=2", examKey: "k1" });
  assert.match(xml, /a=1&amp;b=2/);
  const fullUrl = "https://example.com/api/interviews/1";
  const expectedHeader = crypto.createHash("sha256").update(`${fullUrl}${hash}`).digest("hex");
  const matched = inspectSebRequest(
    {
      protocol: "https",
      originalUrl: "/api/interviews/1",
      headers: {
        host: "example.com",
        "user-agent": "Mozilla/5.0 SEB/3.5",
        "x-safeexambrowser-configkeyhash": expectedHeader,
      },
    },
    { sebConfigKeyHash: hash }
  );
  assert.equal(matched.isSeb, true);
  assert.equal(matched.headerMatched, true);
});

test("Sitemap XML emits valid URLs and escapes ampersands", () => {
  const xml = buildSitemapXml("https://verity.example", [{ _id: "abc&123", updatedAt: new Date("2027-01-01") }]);
  assert.match(xml, /https:\/\/verity\.example\/roles/);
  assert.match(xml, /https:\/\/verity\.example\/jobs\/abc&amp;123/);
});

test("detectResumeMime validates binary signatures and blocks spoofed text", () => {
  assert.equal(detectResumeMime(Buffer.from("%PDF-1.7\n...")), "application/pdf");
  assert.equal(
    detectResumeMime(Buffer.from([0x50, 0x4b, 0x03, 0x04])),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
  assert.equal(detectResumeMime(Buffer.from("<html><script>alert(1)</script></html>")), null);
});

test("rateLimit returns 429 after max requests in window", async () => {
  const middleware = rateLimit({ windowMs: 60_000, max: 2, prefix: "test_rl" });
  const makeReq = () => ({ ip: "127.0.0.99" });
  const runOnce = () =>
    new Promise((resolve) => {
      const headers = {};
      const res = {
        setHeader: (k, v) => {
          headers[k] = v;
        },
        status: (code) => ({
          json: (body) => resolve({ status: code, body, headers }),
        }),
      };
      middleware(makeReq(), res, () => resolve({ status: 200 }));
    });

  assert.equal((await runOnce()).status, 200);
  assert.equal((await runOnce()).status, 200);
  const blocked = await runOnce();
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers["Retry-After"]) >= 1);
});

test("getRetentionDays clamps invalid and valid values cleanly", () => {
  const prev = process.env.RETENTION_DAYS;
  process.env.RETENTION_DAYS = "2";
  assert.equal(getRetentionDays(), 90);
  process.env.RETENTION_DAYS = "45";
  assert.equal(getRetentionDays(), 45);
  process.env.RETENTION_DAYS = prev || "";
});
