import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      if (this.props.fallback) {
        return typeof this.props.fallback === "function"
          ? this.props.fallback(this.state.error, () => this.setState({ error: null }))
          : this.props.fallback;
      }
      return (
        <div className="card stack" style={{ margin: 0 }}>
          <div className="round-title" style={{ marginTop: 0, color: "var(--danger)" }}>
            {this.props.title || "Component unavailable"}
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {this.state.error?.message || "An isolated error occurred in this panel."}
          </p>
          <div>
            <button
              type="button"
              className="btn ghost small-btn"
              onClick={() => {
                const msg = String(this.state.error?.message || "");
                if (/dynamically imported module|Importing a module script failed|Loading chunk/i.test(msg)) {
                  window.location.reload();
                  return;
                }
                this.setState({ error: null });
              }}
            >
              Retry panel
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
