import { useEffect, useRef, useState } from "react";
import { api } from "../api";

const LANGUAGES = [
  { id: "javascript", label: "JavaScript (Runnable)" },
  { id: "python", label: "Python (Sandbox)" },
  { id: "sql", label: "SQL (Sandbox)" },
  { id: "text", label: "Pseudocode / Text" },
];

function runJsInIsolatedWorker(source) {
  return new Promise((resolve) => {
    const workerCode = `
      "use strict";
      try {
        self.fetch = undefined;
        self.XMLHttpRequest = undefined;
        self.WebSocket = undefined;
        self.EventSource = undefined;
        self.importScripts = undefined;
      } catch {}
      self.onmessage = function (ev) {
        const logs = [];
        const fmt = (v) => {
          if (typeof v === "string") return v;
          try { return JSON.stringify(v); } catch { return String(v); }
        };
        const fakeConsole = {
          log: (...a) => logs.push(a.map(fmt).join(" ")),
          info: (...a) => logs.push(a.map(fmt).join(" ")),
          warn: (...a) => logs.push("WARN: " + a.map(fmt).join(" ")),
          error: (...a) => logs.push("ERR: " + a.map(fmt).join(" ")),
        };
        const assert = (cond, msg = "Assertion failed") => {
          if (!cond) throw new Error(msg);
        };
        try {
          const fn = new Function("console", "assert", ev.data);
          const ret = fn(fakeConsole, assert);
          if (ret !== undefined) logs.push("=> " + fmt(ret));
          self.postMessage({ ok: true, output: logs.join("\\n") || "(executed with no console output)" });
        } catch (err) {
          self.postMessage({ ok: false, output: (logs.length ? logs.join("\\n") + "\\n" : "") + (err?.stack || err?.message || String(err)) });
        }
      };
    `;
    const blob = new Blob([workerCode], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ ok: false, output: "Execution timed out after 1.5s (possible infinite loop)." });
    }, 1500);

    worker.onmessage = (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(e.data);
    };
    worker.onerror = (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ ok: false, output: e?.message || "Runtime error" });
    };
    worker.postMessage(source);
  });
}

export default function CodeEditorDock({
  questionKey = "",
  value,
  onChange,
  onSubmit,
  onHide,
  canHide = false,
  budgetMin = 3,
  proctorEnabled = false,
  effectiveVoiceMode = true,
  busy = false,
  onPasteBlocked,
}) {
  const [lang, setLang] = useState("javascript");
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const areaRef = useRef(null);
  const telemetryRef = useRef({ typedChars: 0, pastedChars: 0, pasteEvents: 0, runCount: 0, lastRunOk: null });
  const prevValueLenRef = useRef(String(value || "").length);

  useEffect(() => {
    telemetryRef.current = { typedChars: 0, pastedChars: 0, pasteEvents: 0, runCount: 0, lastRunOk: null };
    prevValueLenRef.current = String(value || "").length;
  }, [questionKey]);

  const lineCount = Math.max(1, String(value || "").split("\n").length);

  function buildSubmitPayload() {
    return {
      output: runResult?.output || "",
      telemetry: { ...telemetryRef.current },
    };
  }

  function handleKeyDown(e) {
    if (e.key === "Tab") {
      e.preventDefault();
      const el = areaRef.current;
      if (!el) return;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      prevValueLenRef.current = next.length;
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && value.trim() && !busy) {
      e.preventDefault();
      onSubmit(buildSubmitPayload());
    }
  }

  async function runSandbox() {
    if (!value.trim() || running || lang === "text") return;
    setRunning(true);
    try {
      let result;
      if (lang === "javascript") {
        result = await runJsInIsolatedWorker(value);
      } else {
        const res = await api("/api/interviews/run-code", {
          method: "POST",
          body: { language: lang, code: value },
        });
        result = { ok: Boolean(res?.ok), output: String(res?.output || "") };
      }
      telemetryRef.current.runCount += 1;
      telemetryRef.current.lastRunOk = Boolean(result.ok);
      setRunResult(result);
    } catch (err) {
      telemetryRef.current.runCount += 1;
      telemetryRef.current.lastRunOk = false;
      setRunResult({ ok: false, output: err?.message || "Sandbox unavailable" });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="room-code-dock stack" style={{ gap: 8 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div className="row" style={{ gap: 8, alignItems: "center" }}>
          <label className="small muted" style={{ margin: 0, fontWeight: 600 }}>
            Code Sandbox
          </label>
          <select
            aria-label="Editor language"
            value={lang}
            onChange={(e) => {
              setLang(e.target.value);
              setRunResult(null);
            }}
            style={{ width: "auto", margin: 0, padding: "4px 8px", fontSize: "0.78rem", borderRadius: 6 }}
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
          <span className="muted small" style={{ margin: 0, fontSize: "0.75rem" }}>
            {lineCount} line{lineCount === 1 ? "" : "s"} · Tab indents
          </span>
        </div>

        <div className="row" style={{ gap: 8, alignItems: "center" }}>
          <span className="muted small" style={{ margin: 0 }}>
            {budgetMin} min budget · Silence timer pauses while typing
          </span>
          {canHide && !value.trim() && (
            <button type="button" className="btn ghost small-btn" onClick={onHide}>
              Hide
            </button>
          )}
        </div>
      </div>

      <textarea
        ref={areaRef}
        rows={7}
        className="mono"
        spellCheck={false}
        style={{ fontSize: "0.87rem", lineHeight: 1.5, marginBottom: 0, tabSize: 2 }}
        placeholder={
          lang === "javascript"
            ? "// Write JavaScript here and click 'Run JS' to verify output (isolated Web Worker)..."
            : lang === "sql"
            ? "-- Write your SQL query here..."
            : "// Write your solution, algorithm, or technical notes here..."
        }
        value={value}
        onKeyDown={handleKeyDown}
        onPaste={(e) => {
          if (proctorEnabled) {
            e.preventDefault();
            onPasteBlocked?.();
            return;
          }
          const pasted = e.clipboardData?.getData("text") || "";
          if (pasted) {
            telemetryRef.current.pasteEvents += 1;
            telemetryRef.current.pastedChars += pasted.length;
          }
        }}
        onChange={(e) => {
          const next = e.target.value;
          const delta = Math.max(0, next.length - prevValueLenRef.current);
          prevValueLenRef.current = next.length;
          telemetryRef.current.typedChars += delta;
          onChange(next);
        }}
      />

      {runResult && (
        <pre
          className="answer-box mono"
          style={{
            margin: 0,
            fontSize: "0.8rem",
            borderColor: runResult.ok ? "rgba(52, 211, 153, 0.35)" : "rgba(248, 113, 113, 0.45)",
            color: runResult.ok ? "#a7f3d0" : "#fecaca",
            background: "rgba(9, 13, 22, 0.88)",
            maxHeight: 150,
            overflow: "auto",
          }}
        >
          {runResult.output}
        </pre>
      )}

      {(lang !== "text" || (effectiveVoiceMode && value.trim().length > 0)) && (
        <div className="actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            {lang !== "text" && (
              <button
                type="button"
                className="btn ghost small-btn"
                disabled={!value.trim() || running}
                onClick={runSandbox}
              >
                {running ? "Running..." : `▶ Run ${lang === "javascript" ? "JS" : lang.toUpperCase()}`}
              </button>
            )}
          </div>
          {effectiveVoiceMode && value.trim().length > 0 && (
            <button
              type="button"
              className="btn small-btn"
              disabled={busy}
              onClick={() => onSubmit(buildSubmitPayload())}
            >
              {busy ? "Evaluating..." : "Submit written code / answer →"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
