import { useContext, useState } from "react";

import { errorMessage, resetDemo } from "../api/index.js";
import { AppContext } from "../context/AppContext.jsx";

/** Always visible, so nobody mistakes the records for real ones. */
const DemoBar = ({ onReset }) => {
  const { demo, canResetDemo, signIn } = useContext(AppContext);
  const [status, setStatus] = useState(null); // { busy } | { error } | { done }

  // Until the server says otherwise, assume this is the demo: a missing label is the worse mistake.
  if (demo.data?.enabled === false) {
    return null;
  }

  const handleReset = async () => {
    if (!window.confirm("Delete all changes and rebuild the fictional data? Other visitors will be signed out.")) {
      return;
    }
    setStatus({ busy: true });
    try {
      signIn((await resetDemo()).data);
      onReset();
      setStatus({ done: true });
    } catch (error) {
      setStatus({ error: errorMessage(error) });
    }
  };

  return (
    <section aria-label="Demo" className="sticky top-0 z-40 flex min-h-8 flex-wrap items-center justify-center gap-x-4 bg-amber-300 px-4 text-center text-sm text-amber-950">
      <strong>Demo: fictional data</strong>
      {demo.data?.enabled && canResetDemo && (
        <button
          type="button"
          onClick={handleReset}
          disabled={status?.busy}
          className="min-h-8 px-1 font-semibold underline underline-offset-2 hover:no-underline print:hidden"
        >
          {status?.busy ? "Resetting…" : "Reset demo data"}
        </button>
      )}
      {status?.done && <span role="status">The demo data was reset.</span>}
      {status?.error && <span role="alert">{status.error}</span>}
    </section>
  );
};

export default DemoBar;
