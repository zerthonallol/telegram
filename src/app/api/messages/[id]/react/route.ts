import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages, reactions } from "@/db/schema";
import { badRequest, getCurrentUser, getMember, notFound, unauthorized } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const id = Number((await params).id);
  const [m] = await db.select().from(messages).where(eq(messages.id, id));
  if (!m || !(await getMember(m.chatId, me.id))) return notFound();
  const b = await req.json().catch(() => null);
  const emoji = String(b?.emoji ?? "").slice(0, 8);
  if (!emoji) return badRequest("Нужна реакция");

  const [existing] = await db
    .select()
    .from(reactions)
    .where(and(eq(reactions.messageId, id), eq(reactions.userId, me.id)));
  if (existing && existing.emoji === emoji) {
    await db.delete(reactions).where(and(eq(reactions.messageId, id), eq(reactions.userId, me.id)));
  } else {
    await db
      .insert(reactions)
      .values({ messageId: id, userId: me.id, emoji })
      .onConflictDoUpdate({ target: [reactions.messageId, reactions.userId], set: { emoji } });
  }
  return Response.json({ ok: true });
}
