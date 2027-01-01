import crypto from "node:crypto";

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildSebDict({ startUrl, examKey }) {
  return {
    allowAudioCapture: true,
    allowBrowsingBackForward: false,
    allowDeveloperConsole: false,
    allowDisplayMirroring: false,
    allowPrint: false,
    allowQuit: true,
    allowScreenSharing: true,
    allowSpellCheck: false,
    allowSwitchToApplications: false,
    allowVideoCapture: true,
    allowVirtualMachine: false,
    browserMediaCaptureCamera: true,
    browserMediaCaptureMicrophone: true,
    browserMediaCaptureScreen: true,
    browserViewMode: 1,
    browserWindowAllowAddressBar: false,
    browserWindowAllowReload: true,
    createNewDesktop: true,
    enableAltEsc: false,
    enableAltTab: false,
    enableBrowserWindowToolbar: false,
    enableCtrlEsc: false,
    enablePrintScreen: false,
    enableRightMouse: false,
    enableStartMenu: false,
    examSessionClearCookiesOnStart: false,
    hashedQuitPassword: "",
    mainBrowserWindowHeight: "100%",
    mainBrowserWindowWidth: "100%",
    originatorVersion: "SEB_Verity_1.0",
    sendBrowserExamKey: true,
    showMenuBar: false,
    showReloadButton: true,
    showReloadWarning: false,
    showTaskBar: false,
    startURL: String(startUrl || ""),
    URLFilterEnable: false,
    verityExamKey: String(examKey || ""),
  };
}

export function computeSebConfigKeyHash({ startUrl, examKey }) {
  const dict = buildSebDict({ startUrl, examKey });
  const sorted = Object.keys(dict)
    .sort()
    .reduce((acc, k) => {
      acc[k] = dict[k];
      return acc;
    }, {});
  return crypto.createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}

export function buildSebConfigXml({ startUrl, examKey }) {
  const dict = buildSebDict({ startUrl, examKey });
  const entries = Object.keys(dict)
    .sort()
    .map((k) => {
      const v = dict[k];
      const valTag =
        typeof v === "boolean"
          ? v
            ? "<true/>"
            : "<false/>"
          : typeof v === "number"
          ? `<integer>${Math.trunc(v)}</integer>`
          : `<string>${escapeXml(v)}</string>`;
      return `    <key>${escapeXml(k)}</key>\n    ${valTag}`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
${entries}
  </dict>
</plist>
`;
}

function safeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

export function inspectSebRequest(req, job = null) {
  const ua = String(req?.headers?.["user-agent"] || "");
  const uaIsSeb = /\bSEB\/\d/i.test(ua);
  const reqHash = String(req?.headers?.["x-safeexambrowser-requesthash"] || "").toLowerCase();
  const cfgHeader = String(req?.headers?.["x-safeexambrowser-configkeyhash"] || "").toLowerCase();
  const hasSebRuntime = String(req?.headers?.["x-verity-seb-runtime"] || "") === "1";

  let headerMatched = false;
  if (job?.sebConfigKeyHash && cfgHeader) {
    const host = req?.get?.("host") || req?.headers?.host || "";
    const candidates = [
      host ? `${req?.protocol || "https"}://${host}${req?.originalUrl || ""}` : "",
      req?.headers?.referer || "",
    ].filter(Boolean);
    for (const url of candidates) {
      const expectedCfg = crypto
        .createHash("sha256")
        .update(`${url}${job.sebConfigKeyHash}`)
        .digest("hex");
      if (safeEqualHex(cfgHeader, expectedCfg)) {
        headerMatched = true;
        break;
      }
    }
  }

  const hasSebHeaders = Boolean(reqHash || cfgHeader);
  const strictHash = process.env.STRICT_SEB_CONFIG_HASH === "true";
  const strictRuntime = process.env.STRICT_SEB_ATTESTATION === "true";
  const corroborated = Boolean(headerMatched || hasSebHeaders || hasSebRuntime);
  const spoofSuspected = Boolean(uaIsSeb && !corroborated);

  return {
    uaIsSeb,
    hasSebHeaders,
    hasSebRuntime,
    headerMatched,
    corroborated,
    spoofSuspected,
    isSeb: uaIsSeb && (!strictHash || headerMatched) && (!strictRuntime || corroborated),
  };
}
