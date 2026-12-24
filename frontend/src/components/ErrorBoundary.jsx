import { Component } from "react";

import { Button, linkClass } from "./ui.jsx";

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
      <main role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-semibold">This page stopped working</h1>
        <p className="max-w-md text-ink-muted">
          Something went wrong while showing it. What you already saved is safe. Reloading usually fixes it.
        </p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <a href="/" className={linkClass}>Go to the start page</a>
      </main>
    );
  }
}

export default ErrorBoundary;
