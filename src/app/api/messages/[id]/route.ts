import { eq } from "drizzle-orm";
import { db } from "@/db";
import { messages } from "@/db/schema";
import { badRequest, getCurrentUser, loadMessages, notFound, unauthorized } from "@/lib/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const id = Number((await params).id);
  const [m] = await db.select().from(messages).where(eq(messages.id, id));
  if (!m || m.senderId !== me.id) return notFound();
  const b = await req.json().catch(() => null);
  const text = String(b?.text ?? "").trim().slice(0, 4000);
  if (!text) return badRequest("Пустое сообщение");
  await db.update(messages).set({ text, editedAt: new Date() }).where(eq(messages.id, id));
  const [full] = await loadMessages(m.chatId, me.id, 1, id);
  return Response.json({ message: full });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const id = Number((await params).id);
  const [m] = await db.select().from(messages).where(eq(messages.id, id));
  if (!m || m.senderId !== me.id) return notFound();
  await db.delete(messages).where(eq(messages.id, id));
  return Response.json({ ok: true });
}
