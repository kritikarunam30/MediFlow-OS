import { Alert, Button, Empty } from "./ui.jsx";

/** Shows loading, error or empty messages, and the content once there is some. */
const LoadState = ({ loading, error, onRetry, empty = false, emptyText = "Nothing to show yet.", hasData, children }) => {
  if (error && !hasData) {
    return (
      <Alert tone="error">
        <p>{error}</p>
        <Button variant="secondary" onClick={onRetry} className="mt-3">Try again</Button>
      </Alert>
    );
  }
  if (loading && !hasData) {
    return <p role="status" className="py-8 text-sm text-ink-muted">Loading…</p>;
  }
  if (empty) {
    return <Empty>{emptyText}</Empty>;
  }
  return (
    <>
      {error && <Alert tone="error">Could not refresh: {error}</Alert>}
      {children}
    </>
  );
};

export default LoadState;
