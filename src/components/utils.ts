/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Chat, User } from "./types";

export async function api<T = any>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = opts.body !== undefined;
  const res = await fetch(url, {
    method: opts.method ?? (hasBody ? "POST" : "GET"),
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Ошибка запроса");
  return data as T;
}

export const AVATAR_GRADIENTS: [string, string][] = [
  ["#ff885e", "#ff516a"],
  ["#ffcd6a", "#ffa85c"],
  ["#82b1ff", "#665fff"],
  ["#a0de7e", "#54cb68"],
  ["#53edd6", "#28c9b7"],
  ["#72d5fd", "#2a9ef1"],
  ["#e0a2f3", "#d669ed"],
];
export const NAME_COLORS = ["#e17076", "#faa774", "#a695e7", "#7bc862", "#6ec9cb", "#65aadd", "#ee7aae"];

export const pad = (n: number) => String(n).padStart(2, "0");
export const fmtTime = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

export function fmtChatTime(ms: number) {
  const d = new Date(ms);
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86400000);
  if (diffDays <= 0) return fmtTime(ms);
  if (diffDays < 7) return WEEKDAYS[d.getDay()];
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
}

export function fmtDay(ms: number) {
  const d = new Date(ms);
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86400000);
  if (diffDays === 0) return "Сегодня";
  if (diffDays === 1) return "Вчера";
  const y = d.getFullYear() === new Date().getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
}

export const sameDay = (a: number, b: number) => startOfDay(new Date(a)) === startOfDay(new Date(b));

export function fmtLastSeen(u: User) {
  if (u.isBot) return "бот";
  if (u.online) return "в сети";
  const diff = Date.now() - u.lastSeen;
  if (diff < 60_000) return "был(а) только что";
  if (diff < 3_600_000) return `был(а) ${Math.floor(diff / 60_000)} мин. назад`;
  const d = new Date(u.lastSeen);
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86400000);
  if (days === 0) return `был(а) в ${fmtTime(u.lastSeen)}`;
  if (days === 1) return `был(а) вчера в ${fmtTime(u.lastSeen)}`;
  return `был(а) ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function plural(n: number, forms: [string, string, string]) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return forms[1];
  return forms[2];
}

export const initials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return Array.from(parts[0])[0].toUpperCase();
  return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
};

export const chatPreview = (c: Chat, meId: number) => {
  if (!c.last) return "";
  const text = c.last.text.replace(/\s+/g, " ");
  if (c.last.senderId === meId) return `Вы: ${text}`;
  if (c.type === "group") return `${c.last.senderName.split(" ")[0]}: ${text}`;
  return text;
};

export const EMOJIS = [
  "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "😇", "🙂", "😉", "😍", "🥰", "😘", "😋",
  "😎", "🤩", "🥳", "😏", "😒", "😞", "😔", "😢", "😭", "😤", "😠", "😡", "🤯", "😱", "😨", "🤔",
  "🤗", "🤭", "🙄", "😴", "🤤", "😷", "🤒", "🤠", "👍", "👎", "👌", "✌️", "🤞", "🤝", "👏", "🙌",
  "🙏", "💪", "👋", "🤙", "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "💔", "🔥", "✨", "🎉", "🎁",
  "💯", "✅", "❌", "⭐", "🌈", "☀️", "🌙", "⚡", "🍕", "🍔", "🍟", "🍺", "☕", "🎂", "🐱", "🐶",
];

export const QUICK_REACTIONS = ["👍", "❤️", "🔥", "😂", "😮", "😢", "🎉", "👎"];
