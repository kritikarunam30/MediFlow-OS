import { useEffect, useState } from "react";

import { wakeServer } from "../api/index.js";

/**
 * Wakes a sleeping server while the visitor is still reading or typing.
 * True when that takes long enough to be worth a message.
 */
const useServer = () => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 2500);
    const stop = () => {
      clearTimeout(timer);
      setSlow(false);
    };
    wakeServer().then(stop, stop); // if it stays silent, sending the form says so
    return () => clearTimeout(timer);
  }, []);
  return slow;
};

export default useServer;
