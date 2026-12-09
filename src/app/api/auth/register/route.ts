import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureSeed, onboardUser } from "@/lib/bots";
import { badRequest, createSession, hashPassword, publicUser } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const username = String(b?.username ?? "").trim().toLowerCase().replace(/^@/, "");
  const displayName = String(b?.displayName ?? "").trim().slice(0, 40);
  const password = String(b?.password ?? "");

  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return badRequest("Имя пользователя: 3–20 символов (a–z, 0–9, _)");
  }
  if (!displayName) return badRequest("Введите ваше имя");
  if (password.length < 4) return badRequest("Пароль должен быть не короче 4 символов");

  await ensureSeed();
  const exists = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
  if (exists.length) return badRequest("Это имя пользователя уже занято");

  const [user] = await db
    .insert(users)
    .values({
      username,
      displayName,
      passwordHash: hashPassword(password),
      color: Math.floor(Math.random() * 7),
    })
    .returning();

  await onboardUser(user);
  await createSession(user.id);
  return Response.json({ user: publicUser(user) });
}
