import { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";

import { demoLogin, errorMessage } from "../api/index.js";
import { AppContext } from "../context/AppContext.jsx";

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
    <section className={className} aria-label="Demo accounts">
      <p className="text-sm font-semibold text-primary">Try the demo, no password needed</p>
      {!demo.data && demo.loading && (
        <p role="status" className="mt-3 text-sm text-on-surface-variant">
          Connecting to the server… The first visit can take up to a minute.
        </p>
      )}
      {accounts.length > 0 && (
        <div className={`mt-3 grid gap-3 ${role ? "" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
          {accounts.map((account) => (
            <button
              key={account.username}
              type="button"
              disabled={busy !== null}
              onClick={() => open(account.username)}
              className="rounded-xl bg-primary-container px-4 py-3 text-on-primary-fixed hover:brightness-110 disabled:opacity-60"
            >
              <span className="block font-bold">
                {busy === account.username ? "Opening…" : `Open as ${account.label}`}
              </span>
              <span className="block text-xs">{account.description}</span>
            </button>
          ))}
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {problem}{" "}
          {!demo.data && (
            <button type="button" onClick={demo.reload} className="font-semibold underline">
              Try again
            </button>
          )}
        </p>
      )}
    </section>
  );
};

export default DemoLogin;
