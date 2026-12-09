import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { messages, users } from "@/db/schema";
import {
  badRequest,
  ensurePrivateMembers,
  getCurrentUser,
  getMember,
  insertMessage,
  unauthorized,
} from "@/lib/server";
import { chats } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => null);
  const messageIds: number[] = Array.isArray(b?.messageIds) ? b.messageIds.map(Number) : [];
  const chatIds: number[] = Array.isArray(b?.chatIds) ? b.chatIds.map(Number) : [];
  if (!messageIds.length || !chatIds.length) return badRequest("Выберите сообщения и чаты");

  const msgs = await db.select().from(messages).where(inArray(messages.id, messageIds));
  msgs.sort((a, c) => a.id - c.id);
  let count = 0;
  for (const target of chatIds) {
    if (!(await getMember(target, me.id))) continue;
    const [chat] = await db.select().from(chats).where(eq(chats.id, target));
    await ensurePrivateMembers(chat);
    for (const m of msgs) {
      if (!(await getMember(m.chatId, me.id))) continue;
      let from = m.forwardedFrom;
      if (!from) {
        const [u] = await db.select().from(users).where(eq(users.id, m.senderId));
        from = u?.displayName ?? "Неизвестный";
      }
      await insertMessage({ chatId: target, senderId: me.id, text: m.text, forwardedFrom: from });
      count++;
    }
  }
  return Response.json({ ok: true, count });
}
