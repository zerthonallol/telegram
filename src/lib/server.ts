import crypto from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { chatMembers, chats, messages, reactions, sessions, users } from "@/db/schema";

export const COOKIE = "tg_session";
export type DbUser = typeof users.$inferSelect;

/* ---------- passwords & sessions ---------- */

export function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = crypto.scryptSync(password, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function createSession(userId: number) {
  const token = crypto.randomBytes(32).toString("hex");
  await db.insert(sessions).values({ token, userId });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.token, token));
  jar.delete(COOKIE);
}

export async function getCurrentUser(): Promise<DbUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const rows = await db
    .select({ u: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.token, token))
    .limit(1);
  const u = rows[0]?.u;
  if (!u) return null;
  if (Date.now() - u.lastSeen.getTime() > 8000) {
    await db.update(users).set({ lastSeen: new Date() }).where(eq(users.id, u.id));
  }
  return u;
}

export function publicUser(u: DbUser) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    bio: u.bio,
    color: u.color,
    isBot: u.isBot,
    online: u.isBot || Date.now() - u.lastSeen.getTime() < 25000,
    lastSeen: u.lastSeen.getTime(),
  };
}

export const unauthorized = () => Response.json({ error: "Требуется вход" }, { status: 401 });
export const badRequest = (error: string) => Response.json({ error }, { status: 400 });
export const notFound = () => Response.json({ error: "Не найдено" }, { status: 404 });

/* ---------- typing indicators (in-memory) ---------- */

const g = globalThis as unknown as { __tgTyping?: Map<number, Map<number, number>> };
const typingStore = (g.__tgTyping ??= new Map());

export function setTyping(chatId: number, userId: number, ms = 4000) {
  let m = typingStore.get(chatId);
  if (!m) {
    m = new Map();
    typingStore.set(chatId, m);
  }
  m.set(userId, Date.now() + ms);
}

export function getTyping(chatId: number, exceptUserId: number): number[] {
  const m = typingStore.get(chatId);
  if (!m) return [];
  const now = Date.now();
  const out: number[] = [];
  for (const [uid, until] of m) {
    if (until < now) m.delete(uid);
    else if (uid !== exceptUserId) out.push(uid);
  }
  return out;
}

export function clearTyping(chatId: number, userId: number) {
  typingStore.get(chatId)?.delete(userId);
}

/* ---------- chats ---------- */

export async function getMember(chatId: number, userId: number) {
  const r = await db
    .select()
    .from(chatMembers)
    .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, userId)))
    .limit(1);
  return r[0] ?? null;
}

export async function getOrCreatePrivateChat(a: number, b: number) {
  const saved = a === b;
  const key = saved ? `s:${a}` : `${Math.min(a, b)}:${Math.max(a, b)}`;
  let chat = (await db.select().from(chats).where(eq(chats.privateKey, key)).limit(1))[0];
  if (!chat) {
    chat = (
      await db
        .insert(chats)
        .values({ type: saved ? "saved" : "private", privateKey: key, createdBy: a })
        .onConflictDoNothing()
        .returning()
    )[0];
    if (!chat) chat = (await db.select().from(chats).where(eq(chats.privateKey, key)).limit(1))[0];
  }
  await db.insert(chatMembers).values({ chatId: chat.id, userId: a }).onConflictDoNothing();
  return chat;
}

/** Make sure both participants of a private chat are members (e.g. after one deleted the chat). */
export async function ensurePrivateMembers(chat: { id: number; type: string; privateKey: string | null }) {
  if (chat.type !== "private" || !chat.privateKey) return null;
  const ids = chat.privateKey.split(":").map(Number);
  await db
    .insert(chatMembers)
    .values(ids.map((userId) => ({ chatId: chat.id, userId })))
    .onConflictDoNothing();
  return ids;
}

/* ---------- messages ---------- */

type MsgRow = {
  id: number;
  chat_id: number;
  sender_id: number;
  text: string;
  reply_to_id: number | null;
  forwarded_from: string | null;
  edited_at: number | null;
  created_at: number;
  sender_name: string;
  sender_color: number;
  reply_text: string | null;
  reply_sender: string | null;
};

export async function loadMessages(chatId: number, meId: number, limit = 100, onlyId?: number) {
  const res = await db.execute(sql`
    select * from (
      select m.id, m.chat_id, m.sender_id, m.text, m.reply_to_id, m.forwarded_from,
        floor(extract(epoch from m.edited_at) * 1000)::float8 as edited_at,
        floor(extract(epoch from m.created_at) * 1000)::float8 as created_at,
        u.display_name as sender_name, u.color as sender_color,
        r.text as reply_text, ru.display_name as reply_sender
      from messages m
      join users u on u.id = m.sender_id
      left join messages r on r.id = m.reply_to_id
      left join users ru on ru.id = r.sender_id
      where m.chat_id = ${chatId} ${onlyId ? sql`and m.id = ${onlyId}` : sql``}
      order by m.id desc
      limit ${limit}
    ) t
    order by id asc
  `);
  const rows = res.rows as unknown as MsgRow[];
  const ids = rows.map((r) => r.id);
  const reactionMap = new Map<number, Map<string, { count: number; mine: boolean }>>();
  if (ids.length) {
    const rs = await db.select().from(reactions).where(inArray(reactions.messageId, ids));
    for (const r of rs) {
      let m = reactionMap.get(r.messageId);
      if (!m) reactionMap.set(r.messageId, (m = new Map()));
      const cur = m.get(r.emoji) ?? { count: 0, mine: false };
      cur.count++;
      if (r.userId === meId) cur.mine = true;
      m.set(r.emoji, cur);
    }
  }
  return rows.map((r) => ({
    id: r.id,
    chatId: r.chat_id,
    senderId: r.sender_id,
    senderName: r.sender_name,
    senderColor: r.sender_color,
    text: r.text,
    replyToId: r.reply_to_id,
    replyText: r.reply_text,
    replySender: r.reply_sender,
    forwardedFrom: r.forwarded_from,
    editedAt: r.edited_at,
    createdAt: r.created_at,
    reactions: [...(reactionMap.get(r.id) ?? [])].map(([emoji, v]) => ({ emoji, ...v })),
  }));
}

export async function markRead(chatId: number, userId: number) {
  await db.execute(sql`
    update chat_members
    set last_read_id = greatest(last_read_id, coalesce((select max(id) from messages where chat_id = ${chatId}), 0))
    where chat_id = ${chatId} and user_id = ${userId}
  `);
}

export async function insertMessage(values: {
  chatId: number;
  senderId: number;
  text: string;
  replyToId?: number | null;
  forwardedFrom?: string | null;
}) {
  const [m] = await db.insert(messages).values(values).returning();
  // the sender has obviously read everything up to their own message
  await db
    .update(chatMembers)
    .set({ lastReadId: m.id })
    .where(and(eq(chatMembers.chatId, values.chatId), eq(chatMembers.userId, values.senderId)));
  return m;
}
