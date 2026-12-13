"use client";
import { Component, type ReactNode } from "react";

/** Catches a render error in part of the screen and shows a friendly message with Retry. */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string; compact?: boolean }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(`ReadNear: ${this.props.label || "screen"} failed`, error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <Oops compact={this.props.compact} onRetry={() => this.setState({ failed: false })} label={this.props.label} />;
  }
}

export function Oops({ onRetry, label, compact }: { onRetry: () => void; label?: string; compact?: boolean }) {
  return (
    <div role="alert" style={{ padding: compact ? 20 : "80px 28px", textAlign: "center", position: compact ? "relative" : undefined, zIndex: 1 }}>
      <p style={{ font: "600 17px var(--sans)", margin: "0 0 6px" }}>Something went wrong{label ? ` with the ${label}` : ""}.</p>
      <p className="small" style={{ margin: "0 0 16px" }}>Your data is safe. Try again.</p>
      <button className="btn" style={{ maxWidth: 200, margin: "0 auto" }} onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
