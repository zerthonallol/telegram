import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { badRequest, getCurrentUser, publicUser, unauthorized } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await getCurrentUser();
  if (!me) return Response.json({ user: null }, { status: 401 });
  return Response.json({ user: publicUser(me) });
}

export async function PATCH(req: Request) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const patch: Partial<typeof users.$inferInsert> = {};
  if (typeof b.displayName === "string") {
    const n = b.displayName.trim().slice(0, 40);
    if (!n) return badRequest("Имя не может быть пустым");
    patch.displayName = n;
  }
  if (typeof b.bio === "string") patch.bio = b.bio.trim().slice(0, 200);
  if (typeof b.color === "number" && b.color >= 0 && b.color < 7) patch.color = Math.floor(b.color);
  if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, me.id));
  const [u] = await db.select().from(users).where(eq(users.id, me.id));
  return Response.json({ user: publicUser(u) });
}
