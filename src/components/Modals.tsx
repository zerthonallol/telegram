"use client";

import { useEffect, useState, type ReactNode } from "react";
import Avatar from "./Avatar";
import Icon from "./Icon";
import type { Chat, Member, User } from "./types";
import { api, AVATAR_GRADIENTS, fmtLastSeen, plural } from "./utils";

export function Modal({
  title,
  onClose,
  children,
  width = 400,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
      style={{ animation: "fade .15s" }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-2xl bg-[var(--bg)] shadow-2xl"
        style={{ maxWidth: width, animation: "slideUp .18s ease-out" }}
      >
        <div className="flex items-center gap-3 px-3 py-2">
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <Icon n="close" />
          </button>
          <h2 className="text-[19px] font-semibold">{title}</h2>
        </div>
        {children}
      </div>
    </div>
  );
}

function UserRow({ u, onClick, right }: { u: User; onClick?: () => void; right?: ReactNode }) {
  return (
    <div
      onClick={onClick}
      className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-[var(--bg-hover)]"
    >
      <Avatar name={u.displayName} color={u.color} size={46} online={u.online} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{u.displayName}</div>
        <div className={`truncate text-[13.5px] ${u.online ? "text-[var(--accent)]" : "text-[var(--text-sec)]"}`}>
          {fmtLastSeen(u)} · @{u.username}
        </div>
      </div>
      {right}
    </div>
  );
}

function useUsers(q: string) {
  const [users, setUsers] = useState<User[]>([]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api<{ users: User[] }>(`/api/users?q=${encodeURIComponent(q)}`)
        .then((r) => alive && setUsers(r.users))
        .catch(() => {});
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  return users;
}

export function ContactsModal({ onClose, onPick }: { onClose: () => void; onPick: (u: User) => void }) {
  const [q, setQ] = useState("");
  const users = useUsers(q);
  return (
    <Modal title="Контакты" onClose={onClose}>
      <div className="px-4 pb-2">
        <input autoFocus className="field" placeholder="Поиск по имени или @username" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="thin-scroll min-h-[200px] flex-1 overflow-y-auto px-2 pb-3">
        {users.map((u) => (
          <UserRow key={u.id} u={u} onClick={() => onPick(u)} />
        ))}
        {!users.length && <div className="p-8 text-center text-[var(--text-sec)]">Никого не найдено</div>}
      </div>
    </Modal>
  );
}

export function NewGroupModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<User[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const users = useUsers(q);

  const toggle = (u: User) =>
    setPicked((p) => (p.some((x) => x.id === u.id) ? p.filter((x) => x.id !== u.id) : [...p, u]));

  async function create() {
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ id: number }>("/api/chats", {
        body: { type: "group", title, memberIds: picked.map((p) => p.id) },
      });
      onCreated(r.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Ошибка");
      setBusy(false);
    }
  }

  return (
    <Modal title="Новая группа" onClose={onClose}>
      <div className="space-y-3 px-4 pb-2">
        <input autoFocus className="field" placeholder="Название группы" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        {picked.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {picked.map((u) => (
              <button
                key={u.id}
                onClick={() => toggle(u)}
                className="flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--bg-hover)] py-1 pl-1 pr-3 text-sm"
              >
                <Avatar name={u.displayName} color={u.color} size={24} />
                {u.displayName}
              </button>
            ))}
          </div>
        )}
        <input className="field" placeholder="Добавить участников…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="thin-scroll min-h-[160px] flex-1 overflow-y-auto px-2">
        {users.map((u) => (
          <UserRow
            key={u.id}
            u={u}
            onClick={() => toggle(u)}
            right={
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                  picked.some((p) => p.id === u.id)
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                    : "border-[var(--text-sec)]/50"
                }`}
              >
                {picked.some((p) => p.id === u.id) && <Icon n="check" size={16} />}
              </span>
            }
          />
        ))}
      </div>
      <div className="p-4">
        {err && <div className="mb-2 text-sm text-[#e53935]">{err}</div>}
        <button className="btn-primary" disabled={busy || !title.trim()} onClick={create}>
          Создать группу{picked.length ? ` (${picked.length + 1})` : ""}
        </button>
      </div>
    </Modal>
  );
}

export function SettingsModal({
  me,
  theme,
  setTheme,
  onClose,
  onSaved,
}: {
  me: User;
  theme: "light" | "dark";
  setTheme: (t: "light" | "dark") => void;
  onClose: () => void;
  onSaved: (u: User) => void;
}) {
  const [name, setName] = useState(me.displayName);
  const [bio, setBio] = useState(me.bio);
  const [color, setColor] = useState(me.color);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ user: User }>("/api/me", { method: "PATCH", body: { displayName: name, bio, color } });
      onSaved(r.user);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Ошибка");
      setBusy(false);
    }
  }

  return (
    <Modal title="Настройки" onClose={onClose}>
      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <div className="flex flex-col items-center gap-2 py-2">
          <Avatar name={name || "?"} color={color} size={96} />
          <div className="text-[var(--text-sec)]">@{me.username}</div>
          <div className="flex gap-2">
            {AVATAR_GRADIENTS.map(([a, b], i) => (
              <button
                key={i}
                onClick={() => setColor(i)}
                aria-label={`Цвет ${i + 1}`}
                className="h-7 w-7 cursor-pointer rounded-full"
                style={{
                  background: `linear-gradient(180deg, ${a}, ${b})`,
                  outline: color === i ? "2px solid var(--accent)" : "none",
                  outlineOffset: 2,
                }}
              />
            ))}
          </div>
        </div>
        <input className="field" placeholder="Имя" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <input className="field" placeholder="О себе" value={bio} maxLength={200} onChange={(e) => setBio(e.target.value)} />
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="flex w-full cursor-pointer items-center gap-4 rounded-xl px-2 py-2 hover:bg-[var(--bg-hover)]"
        >
          <Icon n={theme === "dark" ? "sun" : "moon"} className="text-[var(--text-sec)]" />
          <span className="flex-1 text-left">Тёмная тема</span>
          <span className={`flex h-5 w-9 items-center rounded-full px-0.5 transition ${theme === "dark" ? "bg-[var(--accent)]" : "bg-[#c4c9cc]"}`}>
            <span className={`h-4 w-4 rounded-full bg-white transition ${theme === "dark" ? "translate-x-4" : ""}`} />
          </span>
        </button>
        {err && <div className="text-sm text-[#e53935]">{err}</div>}
        <button className="btn-primary" disabled={busy || !name.trim()} onClick={save}>
          Сохранить
        </button>
      </div>
    </Modal>
  );
}

export function ForwardModal({
  chats,
  onClose,
  onForward,
}: {
  chats: Chat[];
  onClose: () => void;
  onForward: (chatId: number) => void;
}) {
  const [q, setQ] = useState("");
  const list = chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Переслать в…" onClose={onClose}>
      <div className="px-4 pb-2">
        <input autoFocus className="field" placeholder="Поиск" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="thin-scroll min-h-[200px] flex-1 overflow-y-auto px-2 pb-3">
        {list.map((c) => (
          <div
            key={c.id}
            onClick={() => onForward(c.id)}
            className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-[var(--bg-hover)]"
          >
            <Avatar name={c.title} color={c.other?.color ?? c.color} size={46} saved={c.type === "saved"} />
            <span className="truncate font-medium">{c.title}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function InfoPanel({
  chat,
  me,
  status,
  onClose,
  onOpenUser,
  onRenamed,
}: {
  chat: Chat;
  me: User;
  status: string;
  onClose: () => void;
  onOpenUser: (u: User) => void;
  onRenamed: () => void;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => {
    if (chat.type !== "group") return;
    let alive = true;
    const load = () =>
      api<{ members: Member[] }>(`/api/chats/${chat.id}`)
        .then((r) => alive && setMembers(r.members))
        .catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [chat.id, chat.type]);

  const isOwner = members.find((m) => m.id === me.id)?.role === "owner";
  const canRename = chat.type === "group" && isOwner;

  async function rename() {
    const t = window.prompt("Новое название группы", chat.title);
    if (!t || !t.trim()) return;
    try {
      await api(`/api/chats/${chat.id}`, { method: "PATCH", body: { title: t } });
      onRenamed();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Ошибка");
    }
  }

  const o = chat.other;
  return (
    <div
      className="absolute right-0 top-0 z-30 flex h-full w-full flex-col bg-[var(--bg)] shadow-2xl sm:w-[380px]"
      style={{ animation: "slideLeft .2s ease-out" }}
    >
      <div className="flex h-[56px] shrink-0 items-center gap-4 px-3">
        <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
          <Icon n="close" />
        </button>
        <h3 className="flex-1 text-[19px] font-semibold">{chat.type === "group" ? "Информация о группе" : "Информация"}</h3>
        {canRename && (
          <button className="icon-btn" onClick={rename} aria-label="Переименовать">
            <Icon n="edit" size={22} />
          </button>
        )}
      </div>
      <div className="thin-scroll flex-1 overflow-y-auto">
        <div className="flex flex-col items-center gap-1 px-4 py-5">
          <Avatar name={chat.title} color={o?.color ?? chat.color} size={110} saved={chat.type === "saved"} online={!!o?.online} />
          <div className="mt-3 text-center text-[22px] font-semibold">{chat.title}</div>
          <div className="text-[14px] text-[var(--text-sec)]">{status}</div>
        </div>
        <div className="space-y-4 border-t border-[var(--border)] px-5 py-4">
          {o && (
            <>
              <div>
                <div className="text-[15.5px]">@{o.username}</div>
                <div className="text-[13px] text-[var(--text-sec)]">Имя пользователя</div>
              </div>
              {o.bio && (
                <div>
                  <div className="text-[15.5px]">{o.bio}</div>
                  <div className="text-[13px] text-[var(--text-sec)]">О себе</div>
                </div>
              )}
            </>
          )}
          {chat.type === "group" && chat.description && (
            <div>
              <div className="text-[15.5px]">{chat.description}</div>
              <div className="text-[13px] text-[var(--text-sec)]">Описание</div>
            </div>
          )}
          {chat.type === "saved" && <div className="text-[var(--text-sec)]">Сохраняйте здесь сообщения, заметки и ссылки.</div>}
        </div>
        {chat.type === "group" && (
          <div className="border-t border-[var(--border)] px-2 py-3">
            <div className="px-3 pb-1 text-[14px] font-medium text-[var(--accent)]">
              {members.length || chat.membersCount} {plural(members.length || chat.membersCount, ["участник", "участника", "участников"])}
            </div>
            {members.map((m) => (
              <div
                key={m.id}
                onClick={() => m.id !== me.id && onOpenUser(m)}
                className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-[var(--bg-hover)]"
              >
                <Avatar name={m.displayName} color={m.color} size={44} online={m.online} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {m.displayName}
                    {m.id === me.id && <span className="text-[var(--text-sec)]"> (вы)</span>}
                  </div>
                  <div className={`text-[13px] ${m.online ? "text-[var(--accent)]" : "text-[var(--text-sec)]"}`}>{fmtLastSeen(m)}</div>
                </div>
                {m.role === "owner" && <span className="text-[12px] text-[var(--text-sec)]">владелец</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
