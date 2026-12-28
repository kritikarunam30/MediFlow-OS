import { createContext, useCallback, useEffect, useMemo, useState } from "react";

import { readSession, writeSession } from "../api/index.js";

export const AppContext = createContext(null);

export const AppProvider = ({ children }) => {
  const [session, setSession] = useState(readSession);

  const signIn = useCallback((next) => {
    writeSession(next);
    setSession(next);
  }, []);

  const signOut = useCallback(() => {
    writeSession(null);
    setSession(null);
  }, []);

  useEffect(() => {
    window.addEventListener("mediflow:signed-out", signOut);
    return () => window.removeEventListener("mediflow:signed-out", signOut);
  }, [signOut]);

  const value = useMemo(() => {
    const userFor = (role) => (session?.role === role ? session.user : null);
    return {
      activeRole: session?.role ?? null,
      selectedDoctor: userFor("doctor"),
      selectedPatient: userFor("patient"),
      selectedAdmin: userFor("admin"),
      signIn,
      signOut,
    };
  }, [session, signIn, signOut]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};
