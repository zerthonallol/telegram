import { getCurrentUser, getMember, notFound, setTyping, unauthorized } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const chatId = Number((await params).id);
  if (!(await getMember(chatId, me.id))) return notFound();
  setTyping(chatId, me.id);
  return Response.json({ ok: true });
}
