import { useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "../api/index.js";

/**
 * Load data when a screen opens and track its loading and error states.
 * `request` must be stable: a module function or one wrapped in useCallback.
 */
const useLoad = (request) => {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    setState((prev) => ({ ...prev, error: null, loading: true }));
    try {
      const response = await request();
      // Ignore a slow answer that a newer request has already replaced.
      if (call === latest.current) {
        setState({ data: response.data, error: null, loading: false });
      }
    } catch (error) {
      if (call === latest.current) {
        setState((prev) => ({ ...prev, error: errorMessage(error), loading: false }));
      }
    }
  }, [request]);

  useEffect(() => {
    reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  return { ...state, reload };
};

export default useLoad;
