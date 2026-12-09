import { and, asc, desc, ilike, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, publicUser, unauthorized } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/^@/, "").replace(/[%_\\]/g, "");
  const where = q
    ? and(ne(users.id, me.id), or(ilike(users.username, `%${q}%`), ilike(users.displayName, `%${q}%`)))
    : ne(users.id, me.id);
  const rows = await db.select().from(users).where(where).orderBy(desc(users.isBot), asc(users.displayName)).limit(40);
  return Response.json({ users: rows.map(publicUser) });
}
