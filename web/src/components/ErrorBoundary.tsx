import React from "react";

const RELOADED = "traceline_reloaded";

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    // After a new release, an open tab asks for page files that no longer exist. One reload fixes that.
    if (!/dynamically imported module|module script/i.test(error.message)) return;
    try {
      if (sessionStorage.getItem(RELOADED)) return;
      sessionStorage.setItem(RELOADED, "1");
      window.location.reload();
    } catch {
      // Storage is blocked, the message below still offers a reload
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-xl font-semibold tracking-tight">This page stopped working</h1>
        <p className="text-sm text-ink-soft max-w-sm">Your incidents and runbooks are saved. Reload to continue.</p>
        <button
          type="button"
          onClick={() => window.location.assign("/")}
          className="px-4 py-2 rounded-md bg-action hover:bg-action-hover text-action-ink font-medium"
        >
          Reload
        </button>
      </div>
    );
  }
}
