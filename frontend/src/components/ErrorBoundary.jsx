import { Component } from "react";

/** Without this, one display error would leave the visitor with an empty white page. */
class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <main role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <h1 className="font-display text-2xl font-semibold text-primary">This page stopped working</h1>
        <p className="max-w-md text-on-surface-variant">
          Something went wrong while showing it. What you already saved is safe. Reloading usually fixes it.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl bg-primary-container px-6 py-3 font-bold text-on-primary-fixed hover:brightness-110"
        >
          Reload
        </button>
        <a href="/" className="text-sm text-on-surface-variant underline underline-offset-2">Go to the start page</a>
      </main>
    );
  }
}

export default ErrorBoundary;
