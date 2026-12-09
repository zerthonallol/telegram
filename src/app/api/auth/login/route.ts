import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { badRequest, createSession, publicUser, verifyPassword } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const username = String(b?.username ?? "").trim().toLowerCase().replace(/^@/, "");
  const password = String(b?.password ?? "");
  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  if (!user || user.isBot || !verifyPassword(password, user.passwordHash)) {
    return badRequest("Неверное имя пользователя или пароль");
  }
  await createSession(user.id);
  return Response.json({ user: publicUser(user) });
}
