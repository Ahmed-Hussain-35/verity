import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const UIContext = createContext(null);
export const useUI = () => useContext(UIContext);

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [promptInput, setPromptInput] = useState("");
  const dialogRef = useRef(null);
  const promptInputRef = useRef("");
  dialogRef.current = dialog;
  promptInputRef.current = promptInput;

  const toast = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const confirm = useCallback(
    ({ title = "Confirm", message, confirmText = "Confirm", cancelText = "Cancel", danger = false }) =>
      new Promise((resolve) => {
        setDialog((prev) => {
          if (prev) prev.resolve(prev.kind === "prompt" ? null : false);
          return { kind: "confirm", title, message, confirmText, cancelText, danger, resolve };
        });
      }),
    []
  );

  const promptModal = useCallback(
    ({
      title = "Confirm action",
      message,
      placeholder = "",
      matchText = "",
      confirmText = "Confirm",
      cancelText = "Cancel",
      danger = false,
    }) => {
      setPromptInput("");
      return new Promise((resolve) => {
        setDialog((prev) => {
          if (prev) prev.resolve(prev.kind === "prompt" ? null : false);
          return {
            kind: "prompt",
            title,
            message,
            placeholder,
            matchText,
            confirmText,
            cancelText,
            danger,
            resolve,
          };
        });
      });
    },
    []
  );

  const closeDialog = useCallback((result) => {
    const curr = dialogRef.current;
    if (!curr) return;
    curr.resolve(result);
    setDialog(null);
    setPromptInput("");
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        closeDialog(dialog.kind === "prompt" ? null : false);
      } else if (e.key === "Enter" && dialog.kind === "prompt") {
        const val = promptInputRef.current;
        if (!dialog.matchText || val.trim() === dialog.matchText) {
          e.preventDefault();
          closeDialog(val);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, closeDialog]);

  return (
    <UIContext.Provider value={{ toast, confirm, promptModal }}>
      {children}

      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.type}`}>
              {t.message}
            </div>
          ))}
        </div>
      )}

      {dialog && (
        <div
          className="modal-back"
          style={{ zIndex: 120 }}
          onClick={() => closeDialog(dialog.kind === "prompt" ? null : false)}
        >
          <div className="modal stack" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h3 style={{ margin: 0 }}>{dialog.title}</h3>
            <p className="muted" style={{ margin: 0, whiteSpace: "pre-line" }}>
              {dialog.message}
            </p>
            {dialog.kind === "prompt" && (
              <input
                autoFocus
                placeholder={dialog.placeholder}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
              />
            )}
            <div className="actions" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn ghost small-btn"
                onClick={() => closeDialog(dialog.kind === "prompt" ? null : false)}
              >
                {dialog.cancelText}
              </button>
              <button
                type="button"
                className={`btn small-btn ${dialog.danger ? "danger-solid" : ""}`}
                disabled={
                  dialog.kind === "prompt" &&
                  Boolean(dialog.matchText) &&
                  promptInput.trim() !== dialog.matchText
                }
                onClick={() => closeDialog(dialog.kind === "prompt" ? promptInput : true)}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </UIContext.Provider>
  );
}
