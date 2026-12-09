"use client";

import { useCallback, useEffect, useState } from "react";
import AuthScreen from "./AuthScreen";
import Messenger from "./Messenger";
import type { User } from "./types";
import { api } from "./utils";

export default function App() {
  const [me, setMe] = useState<User | null | undefined>(undefined);
  const [theme, setThemeState] = useState<"light" | "dark">("light");

  useEffect(() => {
    const saved = localStorage.getItem("tg-theme");
    const t = saved === "dark" ? "dark" : "light";
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    api<{ user: User }>("/api/me")
      .then((r) => setMe(r.user))
      .catch(() => setMe(null));
  }, []);

  const setTheme = useCallback((t: "light" | "dark") => {
    setThemeState(t);
    localStorage.setItem("tg-theme", t);
    document.documentElement.dataset.theme = t;
  }, []);

  if (me === undefined) {
    return (
      <div className="flex h-[100dvh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[var(--border)] border-t-[var(--accent)]" />
      </div>
    );
  }
  if (me === null) return <AuthScreen onAuth={setMe} />;
  return (
    <Messenger
      me={me}
      setMe={setMe}
      theme={theme}
      setTheme={setTheme}
      onLogout={async () => {
        await api("/api/auth/logout", { method: "POST" }).catch(() => {});
        setMe(null);
      }}
    />
  );
}
