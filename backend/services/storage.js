import crypto from "node:crypto";

function getCfg() {
  const bucket = String(process.env.S3_BUCKET || "").trim();
  const accessKeyId = String(process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = String(process.env.S3_SECRET_ACCESS_KEY || "").trim();
  const region = String(process.env.S3_REGION || "auto").trim();
  const endpoint = String(
    process.env.S3_ENDPOINT || (bucket && region !== "auto" ? `https://s3.${region}.amazonaws.com` : "")
  )
    .trim()
    .replace(/\/+$/, "");
  return { bucket, accessKeyId, secretAccessKey, region, endpoint };
}

export function isObjectStorageConfigured() {
  const c = getCfg();
  return Boolean(c.bucket && c.accessKeyId && c.secretAccessKey && c.endpoint);
}

const sha256Hex = (data) => crypto.createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();

function buildSignedRequest({ method, key, body = Buffer.alloc(0), contentType = "application/octet-stream" }) {
  const c = getCfg();
  const cleanKey = String(key).replace(/^\/+/, "");
  const url = new URL(`${c.endpoint}/${c.bucket}/${cleanKey.split("/").map(encodeURIComponent).join("/")}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);

  const headers = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (method === "PUT" && contentType) headers["content-type"] = contentType;

  const signedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaderKeys.map((k) => `${k}:${headers[k]}\n`).join("");
  const signedHeaders = signedHeaderKeys.join(";");
  const canonicalRequest = [
    method,
    url.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/${c.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmac(`AWS4${c.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, c.region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return { url: url.toString(), headers };
}

export async function putObject({ key, buffer, contentType = "application/octet-stream" }) {
  if (!isObjectStorageConfigured()) return null;
  const { url, headers } = buildSignedRequest({ method: "PUT", key, body: buffer, contentType });
  const res = await fetch(url, {
    method: "PUT",
    headers,
    body: buffer,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Object storage upload failed (${res.status})`);
  return key;
}

export async function getObjectBuffer(key) {
  if (!isObjectStorageConfigured() || !key) return null;
  const { url, headers } = buildSignedRequest({ method: "GET", key });
  const res = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Object storage read failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

export async function deleteObject(key) {
  if (!isObjectStorageConfigured() || !key) return false;
  const { url, headers } = buildSignedRequest({ method: "DELETE", key });
  const res = await fetch(url, { method: "DELETE", headers, signal: AbortSignal.timeout(10000) }).catch(() => null);
  return Boolean(res && res.ok);
}
