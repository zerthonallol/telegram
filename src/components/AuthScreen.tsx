"use client";

import { useState } from "react";
import type { User } from "./types";
import { api } from "./utils";

export default function AuthScreen({ onAuth }: { onAuth: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = mode === "login" ? { username, password } : { username, displayName, password };
      const r = await api<{ user: User }>(`/api/auth/${mode}`, { body });
      onAuth(r.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[100dvh] items-center justify-center overflow-y-auto bg-[var(--bg)] p-4">
      <form onSubmit={submit} className="w-full max-w-[360px] text-center">
        <div className="mx-auto mb-6 flex h-[120px] w-[120px] items-center justify-center rounded-full bg-[#3390ec] shadow-lg">
          <svg width="64" height="64" viewBox="0 0 24 24" fill="#fff" aria-hidden>
            <path d="M21.9 4.4 18.7 19.5c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.3c-.3.3-.5.5-1 .5l.4-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.6 13.3 1.9 11.8c-1-.3-1-1 .2-1.5L20.4 3.2c.9-.3 1.6.2 1.5 1.2z" />
          </svg>
        </div>
        <h1 className="mb-1 text-[30px] font-bold">Telegram Web</h1>
        <p className="mb-6 text-[15px] text-[var(--text-sec)]">
          {mode === "login" ? "Войдите в свой аккаунт" : "Создайте аккаунт и начните общаться"}
        </p>

        <div className="space-y-3 text-left">
          {mode === "register" && (
            <input
              className="field"
              placeholder="Ваше имя"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={40}
              autoComplete="name"
            />
          )}
          <input
            className="field"
            placeholder="Имя пользователя (a–z, 0–9, _)"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            maxLength={21}
            autoCapitalize="none"
            autoComplete="username"
          />
          <input
            className="field"
            type="password"
            placeholder="Пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </div>

        {error && <div className="mt-3 text-sm text-[#e53935]">{error}</div>}

        <button className="btn-primary mt-5" disabled={busy}>
          {busy ? "Подождите…" : mode === "login" ? "Войти" : "Создать аккаунт"}
        </button>
        <button
          type="button"
          className="mt-4 cursor-pointer text-[15px] font-medium text-[var(--accent)] hover:underline"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError("");
          }}
        >
          {mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}
        </button>
      </form>
    </div>
  );
}
