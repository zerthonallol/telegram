import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { chats, users } from "@/db/schema";
import { scheduleBotReply } from "@/lib/bots";
import {
  badRequest,
  clearTyping,
  ensurePrivateMembers,
  getCurrentUser,
  getMember,
  getTyping,
  insertMessage,
  loadMessages,
  markRead,
  notFound,
  unauthorized,
} from "@/lib/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const chatId = Number((await params).id);
  const member = await getMember(chatId, me.id);
  if (!member) return notFound();
  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 100, 1), 500);

  const msgs = await loadMessages(chatId, me.id, limit);
  const totalRes = await db.execute(sql`
    select count(*)::int as total,
      (select max(last_read_id) from chat_members where chat_id = ${chatId} and user_id <> ${me.id}) as read_up_to
    from messages where chat_id = ${chatId}
  `);
  const info = totalRes.rows[0] as unknown as { total: number; read_up_to: number | null };

  if (url.searchParams.get("read") === "1") await markRead(chatId, me.id);

  const typingIds = getTyping(chatId, me.id);
  let typing: string[] = [];
  if (typingIds.length) {
    const us = await db
      .select({ id: users.id, name: users.displayName })
      .from(users)
      .where(inArray(users.id, typingIds));
    typing = us.map((u) => u.name);
  }

  return Response.json({
    messages: msgs,
    total: info.total,
    hasMore: info.total > msgs.length,
    myLastRead: member.lastReadId,
    readUpTo: info.read_up_to,
    typing,
  });
}

export async function POST(req: Request, { params }: Ctx) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const chatId = Number((await params).id);
  const member = await getMember(chatId, me.id);
  if (!member) return notFound();
  const b = await req.json().catch(() => null);
  const text = String(b?.text ?? "").trim().slice(0, 4000);
  if (!text) return badRequest("Пустое сообщение");
  const replyToId = Number(b?.replyToId) || null;

  const [chat] = await db.select().from(chats).where(eq(chats.id, chatId));
  const ids = await ensurePrivateMembers(chat);

  const m = await insertMessage({ chatId, senderId: me.id, text, replyToId });
  clearTyping(chatId, me.id);

  if (ids) {
    const otherId = ids.find((i) => i !== me.id);
    if (otherId) {
      const [other] = await db.select().from(users).where(eq(users.id, otherId));
      if (other?.isBot) {
        await markRead(chatId, other.id);
        scheduleBotReply(chatId, other, text);
      }
    }
  }

  const [full] = await loadMessages(chatId, me.id, 1, m.id);
  return Response.json({ message: full });
}
