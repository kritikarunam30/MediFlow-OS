/** Shows loading, error or empty messages, and the content once there is some. */
const LoadState = ({ loading, error, onRetry, empty = false, emptyText = "Nothing to show yet.", hasData, children }) => {
  if (error && !hasData) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        <p>{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-xl border border-red-300 px-4 py-2 font-semibold hover:bg-red-100"
        >
          Try again
        </button>
      </div>
    );
  }
  if (loading && !hasData) {
    return (
      <div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading…
      </div>
    );
  }
  if (empty) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }
  return (
    <>
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Could not refresh: {error}
        </p>
      )}
      {children}
    </>
  );
};

export default LoadState;
