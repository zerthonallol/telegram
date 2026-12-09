"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Avatar from "./Avatar";
import ChatView from "./ChatView";
import Icon from "./Icon";
import { ContactsModal, NewGroupModal, SettingsModal } from "./Modals";
import type { Chat, User } from "./types";
import { api, chatPreview, fmtChatTime } from "./utils";

type Folder = "all" | "private" | "group" | "unread";
const FOLDERS: { id: Folder; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "private", label: "Личные" },
  { id: "group", label: "Группы" },
  { id: "unread", label: "Непрочитанные" },
];

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    o.start();
    o.stop(ctx.currentTime + 0.26);
    setTimeout(() => ctx.close(), 400);
  } catch {
    /* audio not available */
  }
}

export default function Messenger({
  me,
  setMe,
  theme,
  setTheme,
  onLogout,
}: {
  me: User;
  setMe: (u: User) => void;
  theme: "light" | "dark";
  setTheme: (t: "light" | "dark") => void;
  onLogout: () => void;
}) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [folder, setFolder] = useState<Folder>("all");
  const [q, setQ] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [fab, setFab] = useState(false);
  const [modal, setModal] = useState<null | "contacts" | "group" | "settings">(null);
  const [found, setFound] = useState<User[]>([]);
  const prevUnread = useRef<number | null>(null);
  const activeRef = useRef<number | null>(null);
  activeRef.current = activeId;

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ chats: Chat[] }>("/api/chats");
      setChats(r.chats);
      setLoaded(true);
      return r.chats;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [refresh]);

  // restore chat from URL hash
  useEffect(() => {
    const id = Number(window.location.hash.slice(1));
    if (id) setActiveId(id);
    const onHash = () => setActiveId(Number(window.location.hash.slice(1)) || null);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const openChat = useCallback((id: number | null) => {
    setActiveId(id);
    history.replaceState(null, "", id ? `#${id}` : window.location.pathname);
  }, []);

  const sorted = useMemo(
    () =>
      [...chats].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.last?.createdAt ?? b.createdAt) - (a.last?.createdAt ?? a.createdAt);
      }),
    [chats],
  );

  const totalUnread = chats.reduce((s, c) => s + (c.muted ? 0 : c.unread), 0);
  useEffect(() => {
    document.title = totalUnread ? `(${totalUnread}) Telegram Web` : "Telegram Web";
    if (prevUnread.current !== null && totalUnread > prevUnread.current) {
      const hidden = chats.some((c) => !c.muted && c.unread > 0 && (c.id !== activeRef.current || document.visibilityState !== "visible"));
      if (hidden) beep();
    }
    prevUnread.current = totalUnread;
  }, [totalUnread, chats]);

  const query = q.trim().toLowerCase();
  const list = sorted.filter((c) => {
    if (query) return c.title.toLowerCase().includes(query) || (c.last?.text ?? "").toLowerCase().includes(query);
    if (folder === "private") return c.type !== "group";
    if (folder === "group") return c.type === "group";
    if (folder === "unread") return c.unread > 0;
    return true;
  });

  useEffect(() => {
    if (!query) {
      setFound([]);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      api<{ users: User[] }>(`/api/users?q=${encodeURIComponent(query)}`)
        .then((r) => alive && setFound(r.users))
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);

  async function openUser(u: User) {
    setModal(null);
    setQ("");
    try {
      const r = await api<{ id: number }>("/api/chats", { body: { type: "private", userId: u.id } });
      await refresh();
      openChat(r.id);
    } catch {
      /* ignore */
    }
  }

  const active = chats.find((c) => c.id === activeId) ?? null;
  const unreadByFolder = (f: Folder) =>
    chats.filter((c) => !c.muted && c.unread > 0 && (f === "all" || (f === "private" ? c.type !== "group" : c.type === "group"))).length;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--bg)]">
      {/* sidebar */}
      <aside
        className={`${active || activeId ? "hidden md:flex" : "flex"} relative w-full shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg)] md:w-[380px] lg:w-[420px]`}
      >
        <div className="flex h-[56px] shrink-0 items-center gap-2 px-2">
          <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="Меню">
            <Icon n="menu" />
          </button>
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-sec)]">
              <Icon n="search" size={20} />
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Поиск"
              className="h-10 w-full rounded-full border-2 border-transparent bg-[var(--bg-input)] pl-10 pr-9 text-[15.5px] outline-none transition focus:border-[var(--accent)] focus:bg-[var(--bg)]"
            />
            {q && (
              <button className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-[var(--text-sec)]" onClick={() => setQ("")} aria-label="Очистить">
                <Icon n="close" size={20} />
              </button>
            )}
          </div>
        </div>

        {!query && (
          <div className="thin-scroll flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--border)] px-2">
            {FOLDERS.map((f) => {
              const n = f.id === "unread" ? chats.filter((c) => c.unread > 0).length : unreadByFolder(f.id);
              return (
                <button
                  key={f.id}
                  onClick={() => setFolder(f.id)}
                  className={`relative flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-2.5 text-[14.5px] font-medium ${
                    folder === f.id ? "text-[var(--accent)]" : "text-[var(--text-sec)] hover:text-[var(--text)]"
                  }`}
                >
                  {f.label}
                  {n > 0 && (
                    <span className="rounded-full bg-[var(--accent)] px-1.5 text-[12px] leading-[18px] text-white">{n}</span>
                  )}
                  {folder === f.id && <span className="absolute inset-x-1 bottom-0 h-[3px] rounded-t-full bg-[var(--accent)]" />}
                </button>
              );
            })}
          </div>
        )}

        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto py-1">
          {!loaded && (
            <div className="space-y-3 p-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex animate-pulse items-center gap-3">
                  <div className="h-[54px] w-[54px] rounded-full bg-[var(--bg-hover)]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-1/2 rounded bg-[var(--bg-hover)]" />
                    <div className="h-3 w-3/4 rounded bg-[var(--bg-hover)]" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {query && list.length > 0 && <div className="px-4 pb-1 pt-2 text-[14px] font-medium text-[var(--accent)]">Чаты</div>}
          {list.map((c) => {
            const isActive = c.id === activeId;
            const mineLast = c.last?.senderId === me.id;
            return (
              <div
                key={c.id}
                onClick={() => {
                  openChat(c.id);
                  setQ("");
                }}
                className={`mx-2 flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
                  isActive ? "bg-[var(--accent)] text-white" : "hover:bg-[var(--bg-hover)]"
                }`}
              >
                <Avatar name={c.title} color={c.other?.color ?? c.color} size={54} saved={c.type === "saved"} online={!!c.other?.online && !c.other.isBot} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    {c.type === "group" && <Icon n="group" size={16} className={isActive ? "text-white/90" : "text-[var(--text-sec)]"} />}
                    <span className="flex-1 truncate text-[16px] font-semibold">{c.title}</span>
                    {c.muted && <Icon n="mute" size={15} className={isActive ? "text-white/80" : "text-[var(--text-sec)]"} />}
                    {mineLast && c.last && (
                      <span className={isActive ? "text-white" : "text-[var(--accent)]"}>
                        <Icon n="check" size={16} />
                      </span>
                    )}
                    <span className={`text-[12.5px] ${isActive ? "text-white/80" : "text-[var(--text-sec)]"}`}>
                      {c.last ? fmtChatTime(c.last.createdAt) : ""}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className={`flex-1 truncate text-[15px] ${isActive ? "text-white/85" : "text-[var(--text-sec)]"}`}>
                      {chatPreview(c, me.id) || <span className="italic opacity-70">Нет сообщений</span>}
                    </span>
                    {c.unread > 0 ? (
                      <span
                        className={`flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[13px] font-medium ${
                          isActive
                            ? "bg-white text-[var(--accent)]"
                            : c.muted
                              ? "bg-[#c4c9cc] text-white dark:bg-[#4d4d4d]"
                              : "bg-[var(--accent)] text-white"
                        }`}
                        style={!isActive && c.muted ? { background: theme === "dark" ? "#4d4d4d" : "#c4c9cc" } : undefined}
                      >
                        {c.unread > 99 ? "99+" : c.unread}
                      </span>
                    ) : (
                      c.pinned && <Icon n="pin" size={16} className={isActive ? "text-white/80" : "text-[var(--text-sec)]"} />
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {query && found.length > 0 && (
            <>
              <div className="px-4 pb-1 pt-3 text-[14px] font-medium text-[var(--accent)]">Глобальный поиск</div>
              {found.map((u) => (
                <div key={u.id} onClick={() => openUser(u)} className="mx-2 flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-[var(--bg-hover)]">
                  <Avatar name={u.displayName} color={u.color} size={46} online={u.online && !u.isBot} />
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{u.displayName}</div>
                    <div className="truncate text-[14px] text-[var(--text-sec)]">@{u.username}</div>
                  </div>
                </div>
              ))}
            </>
          )}

          {loaded && list.length === 0 && (!query || found.length === 0) && (
            <div className="px-6 py-16 text-center text-[var(--text-sec)]">
              {query ? "Ничего не найдено" : folder === "unread" ? "Нет непрочитанных чатов" : "Чатов пока нет"}
            </div>
          )}
        </div>

        {/* floating action button */}
        <div className="absolute bottom-4 right-4 z-20">
          {fab && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setFab(false)} />
              <div className="menu-pop absolute bottom-16 right-0 z-20 w-[220px] overflow-hidden py-1.5">
                <button className="menu-item" onClick={() => { setFab(false); setModal("group"); }}>
                  <Icon n="group" size={20} className="text-[var(--text-sec)]" /> Новая группа
                </button>
                <button className="menu-item" onClick={() => { setFab(false); setModal("contacts"); }}>
                  <Icon n="person" size={20} className="text-[var(--text-sec)]" /> Новое сообщение
                </button>
              </div>
            </>
          )}
          <button
            onClick={() => setFab((v) => !v)}
            aria-label="Новый чат"
            className="relative z-20 flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-lg transition hover:bg-[var(--accent-hover)]"
          >
            <Icon n={fab ? "close" : "edit"} />
          </button>
        </div>

        {/* drawer */}
        {drawer && (
          <div className="fixed inset-0 z-40" style={{ animation: "fade .15s" }}>
            <div className="absolute inset-0 bg-black/45" onClick={() => setDrawer(false)} />
            <div
              className="absolute left-0 top-0 flex h-full w-[300px] max-w-[85vw] flex-col bg-[var(--bg)] shadow-2xl"
              style={{ animation: "slideRight .2s ease-out" }}
            >
              <div className="px-4 pb-3 pt-5" style={{ background: "var(--accent)" }}>
                <div className="flex items-start justify-between">
                  <Avatar name={me.displayName} color={me.color} size={64} />
                  <button
                    className="icon-btn !text-white hover:!bg-white/15"
                    onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                    aria-label="Сменить тему"
                  >
                    <Icon n={theme === "dark" ? "sun" : "moon"} />
                  </button>
                </div>
                <div className="mt-3 text-[17px] font-semibold text-white">{me.displayName}</div>
                <div className="text-[14px] text-white/80">@{me.username}</div>
              </div>
              <div className="flex-1 overflow-y-auto py-2">
                {[
                  { icon: "person", label: "Мой профиль", act: () => setModal("settings") },
                  { icon: "group", label: "Новая группа", act: () => setModal("group") },
                  { icon: "person", label: "Контакты", act: () => setModal("contacts") },
                  {
                    icon: "bookmark",
                    label: "Избранное",
                    act: () => openUser(me),
                  },
                  { icon: "settings", label: "Настройки", act: () => setModal("settings") },
                ].map((it) => (
                  <button
                    key={it.label}
                    className="menu-item !px-5 !py-3"
                    onClick={() => {
                      setDrawer(false);
                      it.act();
                    }}
                  >
                    <Icon n={it.icon} size={22} className="text-[var(--text-sec)]" /> {it.label}
                  </button>
                ))}
                <button className="menu-item !px-5 !py-3" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                  <Icon n="moon" size={22} className="text-[var(--text-sec)]" />
                  <span className="flex-1">Ночной режим</span>
                  <span className={`flex h-5 w-9 items-center rounded-full px-0.5 transition ${theme === "dark" ? "bg-[var(--accent)]" : "bg-[#c4c9cc]"}`}>
                    <span className={`h-4 w-4 rounded-full bg-white transition ${theme === "dark" ? "translate-x-4" : ""}`} />
                  </span>
                </button>
                <button className="menu-item danger !px-5 !py-3" onClick={onLogout}>
                  <Icon n="logout" size={22} /> Выйти
                </button>
              </div>
              <div className="px-5 py-3 text-[12.5px] text-[var(--text-sec)]">Telegram Web · демо-мессенджер</div>
            </div>
          </div>
        )}
      </aside>

      {/* main */}
      <main className={`${active || activeId ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {active ? (
          <ChatView
            key={active.id}
            chat={active}
            me={me}
            chats={chats}
            onBack={() => openChat(null)}
            onRefresh={refresh}
            onOpenChat={async (id) => {
              await refresh();
              openChat(id);
            }}
            onOpenUser={openUser}
            onGone={() => openChat(null)}
          />
        ) : (
          <div className="chat-bg flex flex-1 items-center justify-center">
            <span className="relative rounded-full bg-[var(--chip)] px-4 py-1.5 text-[15px] font-medium text-white">
              {activeId && !loaded ? "Загрузка…" : "Выберите чат, чтобы начать общение"}
            </span>
          </div>
        )}
      </main>

      {modal === "contacts" && <ContactsModal onClose={() => setModal(null)} onPick={openUser} />}
      {modal === "group" && (
        <NewGroupModal
          onClose={() => setModal(null)}
          onCreated={async (id) => {
            setModal(null);
            await refresh();
            openChat(id);
          }}
        />
      )}
      {modal === "settings" && (
        <SettingsModal me={me} theme={theme} setTheme={setTheme} onClose={() => setModal(null)} onSaved={setMe} />
      )}
    </div>
  );
}
