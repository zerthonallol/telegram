import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { chatMembers, chats, messages, users } from "@/db/schema";
import { badRequest, getCurrentUser, getMember, notFound, publicUser, unauthorized } from "@/lib/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const chatId = Number((await params).id);
  const member = await getMember(chatId, me.id);
  if (!member) return notFound();
  const [chat] = await db.select().from(chats).where(eq(chats.id, chatId));
  const rows = await db
    .select({ u: users, role: chatMembers.role })
    .from(chatMembers)
    .innerJoin(users, eq(users.id, chatMembers.userId))
    .where(eq(chatMembers.chatId, chatId));
  return Response.json({
    chat: { id: chat.id, type: chat.type, title: chat.title, description: chat.description, color: chat.color },
    members: rows.map((r) => ({ ...publicUser(r.u), role: r.role })),
  });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const chatId = Number((await params).id);
  const member = await getMember(chatId, me.id);
  if (!member) return notFound();
  const b = await req.json().catch(() => ({}));

  const memberPatch: Partial<typeof chatMembers.$inferInsert> = {};
  if (typeof b.pinned === "boolean") memberPatch.pinned = b.pinned;
  if (typeof b.muted === "boolean") memberPatch.muted = b.muted;
  if (Object.keys(memberPatch).length) {
    await db
      .update(chatMembers)
      .set(memberPatch)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me.id)));
  }

  const chatPatch: Partial<typeof chats.$inferInsert> = {};
  if (typeof b.title === "string" || typeof b.description === "string") {
    const [chat] = await db.select().from(chats).where(eq(chats.id, chatId));
    if (chat.type !== "group" || chat.privateKey === "general" || member.role !== "owner") {
      return badRequest("Недостаточно прав для изменения группы");
    }
    if (typeof b.title === "string") {
      const t = b.title.trim().slice(0, 60);
      if (!t) return badRequest("Название не может быть пустым");
      chatPatch.title = t;
    }
    if (typeof b.description === "string") chatPatch.description = b.description.trim().slice(0, 300);
    await db.update(chats).set(chatPatch).where(eq(chats.id, chatId));
  }
  return Response.json({ ok: true });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const chatId = Number((await params).id);
  const member = await getMember(chatId, me.id);
  if (!member) return notFound();
  const mode = new URL(req.url).searchParams.get("mode");
  const [chat] = await db.select().from(chats).where(eq(chats.id, chatId));

  if (mode === "clear") {
    if (chat.type === "group" && member.role !== "owner") {
      return badRequest("Очистить историю группы может только её создатель");
    }
    await db.delete(messages).where(eq(messages.chatId, chatId));
    return Response.json({ ok: true });
  }

  await db.delete(chatMembers).where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me.id)));
  const left = await db.select({ u: chatMembers.userId }).from(chatMembers).where(eq(chatMembers.chatId, chatId));
  if (left.length === 0 && chat.privateKey !== "general") {
    await db.delete(chats).where(eq(chats.id, chatId));
  } else if (chat.type === "group" && member.role === "owner" && left.length) {
    // hand ownership over to somebody else
    await db
      .update(chatMembers)
      .set({ role: "owner" })
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, left[0].u)));
  }
  return Response.json({ ok: true });
}
