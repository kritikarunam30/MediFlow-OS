import { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";

import { demoLogin, errorMessage } from "../api/index.js";
import { AppContext } from "../context/AppContext.jsx";
import { Alert, Button } from "./ui.jsx";

/** One button per demo account, optionally only those of one role. */
const DemoLogin = ({ role, className = "" }) => {
  const navigate = useNavigate();
  const { demo, signIn } = useContext(AppContext);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  if (demo.data && !demo.data.enabled) {
    return null;
  }

  const open = async (username) => {
    setBusy(username);
    setError(null);
    try {
      const { data } = await demoLogin(username);
      signIn(data);
      navigate(`/${data.role}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const accounts = (demo.data?.accounts ?? []).filter((account) => !role || account.role === role);
  const problem = error ?? (demo.data ? null : demo.error);

  return (
    <section className={className} aria-labelledby="demo-title">
      <h2 id="demo-title" className="text-lg font-semibold">Try the demo, no password needed</h2>
      {!demo.data && demo.loading && (
        <p role="status" className="mt-3 text-sm text-ink-muted">
          Connecting to the server… The first visit can take up to a minute.
        </p>
      )}
      {accounts.length > 0 && (
        <div className={`mt-4 grid gap-3 ${role ? "" : "sm:grid-cols-2"}`}>
          {accounts.map((account) => (
            <Button key={account.username} disabled={busy !== null} onClick={() => open(account.username)} className="flex-col !gap-0 py-3">
              <span className="text-base">{busy === account.username ? "Opening…" : `Open as ${account.label}`}</span>
              <span className="font-normal">{account.description}</span>
            </Button>
          ))}
        </div>
      )}
      {problem && (
        <Alert tone="error" className="mt-3">
          {problem}{" "}
          {!demo.data && (
            <button type="button" onClick={demo.reload} className="font-semibold underline underline-offset-2">
              Try again
            </button>
          )}
        </Alert>
      )}
    </section>
  );
};

export default DemoLogin;
