"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Avatar from "./Avatar";
import Icon from "./Icon";
import { ForwardModal, InfoPanel } from "./Modals";
import type { Chat, Message, User } from "./types";
import { api, EMOJIS, fmtDay, fmtLastSeen, fmtTime, NAME_COLORS, plural, QUICK_REACTIONS, sameDay } from "./utils";

type Props = {
  chat: Chat;
  me: User;
  chats: Chat[];
  onBack: () => void;
  onRefresh: () => void;
  onOpenChat: (id: number) => void;
  onOpenUser: (u: User) => void;
  onGone: () => void;
};

type MessagesResponse = {
  messages: Message[];
  hasMore: boolean;
  myLastRead: number;
  readUpTo: number | null;
  typing: string[];
};

function linkify(t: string, mine: boolean): ReactNode[] {
  return t.split(/(https?:\/\/[^\s]+)/g).map((p, i) =>
    i % 2 ? (
      <a
        key={i}
        href={p}
        target="_blank"
        rel="noopener noreferrer"
        className={mine ? "underline" : "text-[var(--accent)] hover:underline"}
      >
        {p}
      </a>
    ) : (
      p
    ),
  );
}

function Ticks({ read }: { read: boolean }) {
  return read ? (
    <span className="relative inline-block h-[14px] w-[18px]">
      <Icon n="check" size={14} className="absolute left-0 top-0" />
      <Icon n="check" size={14} className="absolute left-[5px] top-0" />
    </span>
  ) : (
    <Icon n="check" size={14} />
  );
}

export default function ChatView({ chat, me, chats, onBack, onRefresh, onOpenChat, onOpenUser, onGone }: Props) {
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [typing, setTyping] = useState<string[]>([]);
  const [readUpTo, setReadUpTo] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [firstUnread, setFirstUnread] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menu, setMenu] = useState<{ m: Message; x: number; y: number } | null>(null);
  const [headMenu, setHeadMenu] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [info, setInfo] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [newCount, setNewCount] = useState(0);
  const [toast, setToast] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const mutSeq = useRef(0);
  const limitRef = useRef(100);
  const firstLoad = useRef(false);
  const initialScrolled = useRef(false);
  const prevLast = useRef(0);
  const anchor = useRef<number | null>(null);
  const lastTypingPing = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const longPress = useRef<ReturnType<typeof setTimeout>>(undefined);

  const showToast = useCallback((t: string) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  }, []);

  const load = useCallback(async () => {
    const start = mutSeq.current;
    try {
      const visible = document.visibilityState === "visible";
      const r = await api<MessagesResponse>(
        `/api/chats/${chat.id}/messages?limit=${limitRef.current}&read=${visible ? 1 : 0}`,
      );
      if (start !== mutSeq.current) return;
      setMsgs(r.messages);
      setTyping(r.typing);
      setReadUpTo(r.readUpTo);
      setHasMore(r.hasMore);
      if (!firstLoad.current) {
        firstLoad.current = true;
        const fu = r.messages.find((m) => m.id > r.myLastRead && m.senderId !== me.id);
        setFirstUnread(fu?.id ?? null);
        setLoaded(true);
      }
    } catch {
      /* network hiccup — try again on next tick */
    }
  }, [chat.id, me.id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 1500);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [load]);

  /* scrolling behaviour */
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !loaded) return;
    if (anchor.current !== null) {
      el.scrollTop = el.scrollHeight - anchor.current;
      anchor.current = null;
      return;
    }
    const last = msgs[msgs.length - 1];
    const lastId = last?.id ?? 0;
    if (!initialScrolled.current) {
      initialScrolled.current = true;
      const d = el.querySelector("[data-unread-divider]");
      if (d) d.scrollIntoView({ block: "center" });
      else el.scrollTop = el.scrollHeight;
      prevLast.current = lastId;
      return;
    }
    if (lastId > prevLast.current && last) {
      const added = msgs.filter((m) => m.id > prevLast.current && m.senderId !== me.id).length;
      if (stick.current || last.senderId === me.id) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else if (added) {
        setNewCount((c) => c + added);
      }
    }
    prevLast.current = lastId;
  }, [msgs, loaded, me.id]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = near;
    setAtBottom(near);
    if (near) setNewCount(0);
  }

  function scrollToBottom() {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }

  function scrollToMsg(id: number | null) {
    if (!id) return;
    const el = scrollRef.current?.querySelector(`[data-mid="${id}"]`);
    if (!el) return showToast("Сообщение не найдено");
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.animate([{ filter: "brightness(1.35)" }, { filter: "none" }], { duration: 1100 });
  }

  function loadMore() {
    const el = scrollRef.current;
    if (el) anchor.current = el.scrollHeight - el.scrollTop;
    limitRef.current += 100;
    load();
  }

  /* composer */
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  }, [text]);

  useEffect(() => {
    if (replyTo || editing) taRef.current?.focus();
  }, [replyTo, editing]);

  function onChangeText(v: string) {
    setText(v);
    const now = Date.now();
    if (v.trim() && !editing && now - lastTypingPing.current > 3000) {
      lastTypingPing.current = now;
      api(`/api/chats/${chat.id}/typing`, { method: "POST", body: {} }).catch(() => {});
    }
  }

  async function send() {
    const t = text.trim();
    if (!t) return;
    setEmojiOpen(false);
    if (editing) {
      const id = editing.id;
      setText("");
      setEditing(null);
      mutSeq.current++;
      try {
        const r = await api<{ message: Message }>(`/api/messages/${id}`, { method: "PATCH", body: { text: t } });
        setMsgs((ms) => ms.map((m) => (m.id === id ? r.message : m)));
      } catch (e) {
        showToast(e instanceof Error ? e.message : "Ошибка");
      } finally {
        mutSeq.current++;
      }
      onRefresh();
      return;
    }
    const reply = replyTo;
    setText("");
    setReplyTo(null);
    stick.current = true;
    mutSeq.current++;
    try {
      const r = await api<{ message: Message }>(`/api/chats/${chat.id}/messages`, {
        body: { text: t, replyToId: reply?.id },
      });
      setMsgs((ms) => (ms.some((m) => m.id === r.message.id) ? ms : [...ms, r.message]));
    } catch (e) {
      setText(t);
      showToast(e instanceof Error ? e.message : "Не удалось отправить");
    } finally {
      mutSeq.current++;
    }
    onRefresh();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === "Escape") {
      setReplyTo(null);
      if (editing) {
        setEditing(null);
        setText("");
      }
    }
  }

  function insertEmoji(em: string) {
    const ta = taRef.current;
    if (!ta) return setText((t) => t + em);
    const s = ta.selectionStart ?? text.length;
    const e = ta.selectionEnd ?? text.length;
    const next = text.slice(0, s) + em + text.slice(e);
    setText(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(s + em.length, s + em.length);
    });
  }

  /* message actions */
  async function deleteMsg(m: Message) {
    mutSeq.current++;
    setMsgs((ms) => ms.filter((x) => x.id !== m.id));
    try {
      await api(`/api/messages/${m.id}`, { method: "DELETE" });
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка");
    } finally {
      mutSeq.current++;
    }
    onRefresh();
  }

  async function react(m: Message, emoji: string) {
    mutSeq.current++;
    try {
      await api(`/api/messages/${m.id}/react`, { body: { emoji } });
    } catch {
      /* ignore */
    }
    mutSeq.current++;
    load();
  }

  async function forwardTo(chatId: number) {
    if (!forwardMsg) return;
    try {
      await api("/api/forward", { body: { messageIds: [forwardMsg.id], chatIds: [chatId] } });
      setForwardMsg(null);
      onOpenChat(chatId);
      onRefresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка");
    }
  }

  function openMenu(m: Message, x: number, y: number) {
    const w = 240;
    const h = 330;
    setMenu({
      m,
      x: Math.max(8, Math.min(x, window.innerWidth - w - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - h - 8)),
    });
  }

  /* chat-level actions */
  async function patchChat(body: object) {
    setHeadMenu(false);
    await api(`/api/chats/${chat.id}`, { method: "PATCH", body }).catch((e) => showToast(e.message));
    onRefresh();
  }
  async function clearHistory() {
    setHeadMenu(false);
    if (!window.confirm("Удалить всю историю сообщений в этом чате?")) return;
    try {
      mutSeq.current++;
      await api(`/api/chats/${chat.id}?mode=clear`, { method: "DELETE" });
      setMsgs([]);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка");
    } finally {
      mutSeq.current++;
    }
    onRefresh();
  }
  async function leaveChat() {
    setHeadMenu(false);
    const q = chat.type === "group" ? "Покинуть группу?" : "Удалить этот чат?";
    if (!window.confirm(q)) return;
    await api(`/api/chats/${chat.id}`, { method: "DELETE" }).catch(() => {});
    onGone();
    onRefresh();
  }

  /* derived */
  const isTyping = typing.length > 0;
  let status = "";
  if (isTyping) status = chat.type === "group" ? `${typing.join(", ")} печатает` : "печатает";
  else if (chat.type === "group") status = `${chat.membersCount} ${plural(chat.membersCount, ["участник", "участника", "участников"])}`;
  else if (chat.type === "private" && chat.other) status = fmtLastSeen(chat.other);
  const statusAccent = isTyping || (chat.type === "private" && chat.other?.online && !chat.other.isBot);

  const q = search.trim().toLowerCase();
  const visibleMsgs = q ? msgs.filter((m) => m.text.toLowerCase().includes(q)) : msgs;
  const group = chat.type === "group";

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
      {/* header */}
      <div className="z-10 flex h-[56px] shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--bg)] px-2">
        {searchOpen ? (
          <>
            <button
              className="icon-btn"
              onClick={() => {
                setSearchOpen(false);
                setSearch("");
              }}
              aria-label="Закрыть поиск"
            >
              <Icon n="back" />
            </button>
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск сообщений"
              className="h-10 flex-1 bg-transparent px-2 text-[16px] outline-none"
            />
            <span className="pr-3 text-sm text-[var(--text-sec)]">{q ? `${visibleMsgs.length} найдено` : ""}</span>
          </>
        ) : (
          <>
            <button className="icon-btn md:hidden" onClick={onBack} aria-label="Назад">
              <Icon n="back" />
            </button>
            <button className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-1 py-1 text-left" onClick={() => setInfo((v) => !v)}>
              <Avatar
                name={chat.title}
                color={chat.other?.color ?? chat.color}
                size={42}
                saved={chat.type === "saved"}
                online={!!chat.other?.online && !chat.other.isBot}
              />
              <div className="min-w-0">
                <div className="truncate text-[16.5px] font-semibold leading-tight">{chat.title}</div>
                <div className={`truncate text-[13.5px] leading-tight ${statusAccent ? "text-[var(--accent)]" : "text-[var(--text-sec)]"}`}>
                  {status}
                  {isTyping && (
                    <span className="ml-1">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </span>
                  )}
                </div>
              </div>
            </button>
            <button className="icon-btn" onClick={() => setSearchOpen(true)} aria-label="Поиск">
              <Icon n="search" />
            </button>
            <div className="relative">
              <button className="icon-btn" onClick={() => setHeadMenu((v) => !v)} aria-label="Меню чата">
                <Icon n="more" />
              </button>
              {headMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setHeadMenu(false)} />
                  <div className="menu-pop absolute right-0 top-11 z-50 w-[250px] overflow-hidden py-1.5">
                    <button className="menu-item" onClick={() => { setHeadMenu(false); setInfo(true); }}>
                      <Icon n="info" size={20} className="text-[var(--text-sec)]" /> Информация
                    </button>
                    <button className="menu-item" onClick={() => { setHeadMenu(false); setSearchOpen(true); }}>
                      <Icon n="search" size={20} className="text-[var(--text-sec)]" /> Поиск
                    </button>
                    <button className="menu-item" onClick={() => patchChat({ pinned: !chat.pinned })}>
                      <Icon n="pin" size={20} className="text-[var(--text-sec)]" /> {chat.pinned ? "Открепить чат" : "Закрепить чат"}
                    </button>
                    <button className="menu-item" onClick={() => patchChat({ muted: !chat.muted })}>
                      <Icon n={chat.muted ? "unmute" : "mute"} size={20} className="text-[var(--text-sec)]" />
                      {chat.muted ? "Включить звук" : "Без звука"}
                    </button>
                    <button className="menu-item" onClick={clearHistory}>
                      <Icon n="broom" size={20} className="text-[var(--text-sec)]" /> Очистить историю
                    </button>
                    <button className="menu-item danger" onClick={leaveChat}>
                      <Icon n="trash" size={20} /> {chat.type === "group" ? "Покинуть группу" : "Удалить чат"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* messages */}
      <div className="chat-bg relative min-h-0 flex-1">
        <div ref={scrollRef} onScroll={onScroll} className="thin-scroll absolute inset-0 overflow-y-auto overflow-x-hidden">
          <div className="relative mx-auto flex min-h-full w-full max-w-[760px] flex-col justify-end px-2 pb-2 pt-2 sm:px-4">
            {!loaded && (
              <div className="flex flex-1 items-center justify-center py-10">
                <div className="h-9 w-9 animate-spin rounded-full border-4 border-white/40 border-t-white" />
              </div>
            )}
            {loaded && hasMore && !q && (
              <button
                onClick={loadMore}
                className="mx-auto mb-2 cursor-pointer rounded-full bg-[var(--chip)] px-4 py-1 text-[13px] font-medium text-white"
              >
                Загрузить ранние сообщения
              </button>
            )}
            {loaded && msgs.length === 0 && (
              <div className="mx-auto my-auto rounded-full bg-[var(--chip)] px-4 py-1.5 text-[14px] text-white">
                Здесь пока нет сообщений. Напишите первым!
              </div>
            )}
            {loaded && q && visibleMsgs.length === 0 && (
              <div className="mx-auto my-auto rounded-full bg-[var(--chip)] px-4 py-1.5 text-[14px] text-white">Ничего не найдено</div>
            )}

            {visibleMsgs.map((m, i) => {
              const prev = visibleMsgs[i - 1];
              const next = visibleMsgs[i + 1];
              const mine = m.senderId === me.id;
              const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
              const first = newDay || prev.senderId !== m.senderId || m.createdAt - prev.createdAt > 300000;
              const last =
                !next || next.senderId !== m.senderId || !sameDay(next.createdAt, m.createdAt) || next.createdAt - m.createdAt > 300000;
              const read = chat.type === "saved" || (readUpTo != null && m.id <= readUpTo);
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="sticky top-1 z-[5] my-2 flex justify-center">
                      <span className="rounded-full bg-[var(--chip)] px-3 py-0.5 text-[13.5px] font-medium text-white backdrop-blur-sm">
                        {fmtDay(m.createdAt)}
                      </span>
                    </div>
                  )}
                  {firstUnread === m.id && !q && (
                    <div
                      data-unread-divider
                      className="-mx-4 my-2 bg-[var(--chip)] py-1 text-center text-[13.5px] font-medium text-white"
                    >
                      Непрочитанные сообщения
                    </div>
                  )}
                  <div
                    data-mid={m.id}
                    className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"} ${first ? "mt-2" : "mt-[2px]"}`}
                  >
                    {group && !mine && (
                      <div className="w-[34px] shrink-0">
                        {last && <Avatar name={m.senderName} color={m.senderColor} size={34} />}
                      </div>
                    )}
                    <div
                      className={`bubble ${mine ? "out" : "in"} ${last ? "tail" : ""} ${m.reactions.length ? "pb-[24px]" : ""}`}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openMenu(m, e.clientX, e.clientY);
                      }}
                      onDoubleClick={() => {
                        setEditing(null);
                        setReplyTo(m);
                      }}
                      onTouchStart={(e) => {
                        const t = e.touches[0];
                        longPress.current = setTimeout(() => openMenu(m, t.clientX, t.clientY), 500);
                      }}
                      onTouchEnd={() => clearTimeout(longPress.current)}
                      onTouchMove={() => clearTimeout(longPress.current)}
                    >
                      {group && !mine && first && (
                        <div className="mb-0.5 text-[14px] font-medium" style={{ color: NAME_COLORS[m.senderColor % 7] }}>
                          {m.senderName}
                        </div>
                      )}
                      {m.forwardedFrom && (
                        <div className="mb-0.5 text-[14px]" style={{ color: mine ? "var(--reply-out)" : "var(--reply-in)" }}>
                          <div className="opacity-80">Переслано от</div>
                          <div className="font-medium">{m.forwardedFrom}</div>
                        </div>
                      )}
                      {m.replyToId !== null && (
                        <div
                          onClick={() => scrollToMsg(m.replyToId)}
                          className="mb-1 cursor-pointer overflow-hidden rounded-[6px] border-l-[3px] py-0.5 pl-2 pr-2 text-[13.5px] leading-tight"
                          style={{
                            borderColor: mine ? "var(--reply-out)" : "var(--reply-in)",
                            background: mine ? "rgba(79,174,78,0.12)" : "rgba(51,144,236,0.1)",
                          }}
                        >
                          <div className="font-medium" style={{ color: mine ? "var(--reply-out)" : "var(--reply-in)" }}>
                            {m.replySender ?? "Сообщение"}
                          </div>
                          <div className="line-clamp-2 opacity-80">{m.replyText ?? "Удалённое сообщение"}</div>
                        </div>
                      )}
                      <span className="whitespace-pre-wrap">{linkify(m.text, mine)}</span>
                      <span className={`spacer ${mine ? "mine" : ""}`} />
                      {m.reactions.length > 0 && (
                        <div className="absolute bottom-[4px] left-[8px] flex gap-1">
                          {m.reactions.map((r) => (
                            <button
                              key={r.emoji}
                              onClick={() => react(m, r.emoji)}
                              className="flex h-[20px] cursor-pointer items-center gap-1 rounded-full px-1.5 text-[12.5px]"
                              style={{
                                background: r.mine ? "var(--accent)" : "rgba(128,128,128,0.22)",
                                color: r.mine ? "#fff" : "inherit",
                              }}
                            >
                              <span>{r.emoji}</span>
                              <span className="font-medium">{r.count}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      <span className="meta">
                        {m.editedAt && <span>изм.</span>}
                        <span>{fmtTime(m.createdAt)}</span>
                        {mine && <Ticks read={read} />}
                      </span>
                    </div>
                  </div>
                </Fragment>
              );
            })}
          </div>
        </div>

        {!atBottom && (
          <button
            onClick={scrollToBottom}
            aria-label="Вниз"
            className="absolute bottom-4 right-4 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[var(--bg)] text-[var(--text-sec)] shadow-lg"
          >
            <Icon n="arrowdown" />
            {newCount > 0 && (
              <span className="absolute -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[12px] font-semibold text-white">
                {newCount}
              </span>
            )}
          </button>
        )}

        {toast && (
          <div className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/75 px-4 py-2 text-[14px] text-white" style={{ animation: "slideUp .15s" }}>
            {toast}
          </div>
        )}
      </div>

      {/* composer */}
      <div className="relative z-10 shrink-0 bg-transparent px-2 pb-2 pt-1 sm:px-4" style={{ marginTop: -1 }}>
        {emojiOpen && (
          <div className="menu-pop thin-scroll mx-auto mb-2 grid max-h-[220px] max-w-[760px] grid-cols-8 gap-1 overflow-y-auto p-2 sm:grid-cols-10" style={{ background: "var(--bg)" }}>
            {EMOJIS.map((em) => (
              <button key={em} onClick={() => insertEmoji(em)} className="cursor-pointer rounded-lg p-1 text-[24px] hover:bg-[var(--bg-hover)]">
                {em}
              </button>
            ))}
          </div>
        )}
        <div className="mx-auto flex max-w-[760px] items-end gap-2">
          <div className="min-w-0 flex-1 overflow-hidden rounded-[18px] bg-[var(--bg)] shadow-[var(--shadow)]">
            {(replyTo || editing) && (
              <div className="flex items-center gap-3 border-b border-[var(--border)] px-3 py-1.5" style={{ animation: "fade .12s" }}>
                <Icon n={editing ? "edit" : "reply"} size={22} className="text-[var(--accent)]" />
                <div className="min-w-0 flex-1 border-l-2 border-[var(--accent)] pl-2 text-[13.5px] leading-tight">
                  <div className="font-medium text-[var(--accent)]">
                    {editing ? "Редактирование" : `Ответ ${replyTo?.senderId === me.id ? "себе" : replyTo?.senderName}`}
                  </div>
                  <div className="truncate text-[var(--text-sec)]">{(editing ?? replyTo)?.text}</div>
                </div>
                <button
                  className="icon-btn !h-8 !w-8"
                  onClick={() => {
                    setReplyTo(null);
                    if (editing) {
                      setEditing(null);
                      setText("");
                    }
                  }}
                  aria-label="Отмена"
                >
                  <Icon n="close" size={20} />
                </button>
              </div>
            )}
            <div className="flex items-end">
              <button className="icon-btn !h-[46px] !w-[46px]" onClick={() => setEmojiOpen((v) => !v)} aria-label="Эмодзи">
                <Icon n="smile" />
              </button>
              <textarea
                ref={taRef}
                value={text}
                rows={1}
                onChange={(e) => onChangeText(e.target.value)}
                onKeyDown={onKeyDown}
                onFocus={() => setEmojiOpen(false)}
                maxLength={4000}
                placeholder="Сообщение"
                className="max-h-[160px] min-h-[46px] flex-1 resize-none bg-transparent py-[11px] text-[16px] leading-[24px] outline-none placeholder:text-[var(--text-sec)]"
              />
              <button className="icon-btn !h-[46px] !w-[46px]" onClick={() => showToast("Отправка файлов недоступна в демо")} aria-label="Прикрепить">
                <Icon n="attach" />
              </button>
            </div>
          </div>
          <button
            onClick={() => (text.trim() ? send() : showToast("Голосовые сообщения недоступны в демо"))}
            aria-label={text.trim() ? "Отправить" : "Голосовое"}
            className="flex h-[46px] w-[46px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-[var(--shadow)] transition hover:bg-[var(--accent-hover)]"
          >
            <Icon n={text.trim() ? (editing ? "check" : "send") : "mic"} size={editing && text.trim() ? 26 : 24} />
          </button>
        </div>
      </div>

      {/* context menu */}
      {menu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu(null);
            }}
          />
          <div className="fixed z-50 w-[240px]" style={{ left: menu.x, top: menu.y }}>
            <div className="menu-pop mb-2 flex justify-between px-2 py-1.5">
              {QUICK_REACTIONS.map((em) => (
                <button
                  key={em}
                  onClick={() => {
                    react(menu.m, em);
                    setMenu(null);
                  }}
                  className="cursor-pointer rounded-full text-[21px] transition hover:scale-125"
                >
                  {em}
                </button>
              ))}
            </div>
            <div className="menu-pop overflow-hidden py-1.5">
              <button className="menu-item" onClick={() => { setEditing(null); setReplyTo(menu.m); setMenu(null); }}>
                <Icon n="reply" size={20} className="text-[var(--text-sec)]" /> Ответить
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  navigator.clipboard?.writeText(menu.m.text).then(() => showToast("Текст скопирован"), () => {});
                  setMenu(null);
                }}
              >
                <Icon n="copy" size={20} className="text-[var(--text-sec)]" /> Копировать текст
              </button>
              {menu.m.senderId === me.id && (
                <button
                  className="menu-item"
                  onClick={() => {
                    setReplyTo(null);
                    setEditing(menu.m);
                    setText(menu.m.text);
                    setMenu(null);
                  }}
                >
                  <Icon n="edit" size={20} className="text-[var(--text-sec)]" /> Изменить
                </button>
              )}
              <button className="menu-item" onClick={() => { setForwardMsg(menu.m); setMenu(null); }}>
                <Icon n="forward" size={20} className="text-[var(--text-sec)]" /> Переслать
              </button>
              {menu.m.senderId === me.id && (
                <button className="menu-item danger" onClick={() => { deleteMsg(menu.m); setMenu(null); }}>
                  <Icon n="trash" size={20} /> Удалить
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {forwardMsg && <ForwardModal chats={chats} onClose={() => setForwardMsg(null)} onForward={forwardTo} />}

      {info && (
        <InfoPanel
          chat={chat}
          me={me}
          status={status}
          onClose={() => setInfo(false)}
          onOpenUser={(u) => {
            setInfo(false);
            onOpenUser(u);
          }}
          onRenamed={onRefresh}
        />
      )}
    </div>
  );
}
