import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { chatMembers, chats, users } from "@/db/schema";
import { insertMessage } from "@/lib/server";
import { badRequest, getCurrentUser, getOrCreatePrivateChat, unauthorized } from "@/lib/server";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

type Row = {
  id: number;
  type: string;
  title: string | null;
  description: string;
  color: number;
  pinned: boolean;
  muted: boolean;
  last_read_id: number;
  created_at: number;
  unread: number;
  members_count: number;
  lm_id: number | null;
  lm_text: string | null;
  lm_sender: number | null;
  lm_sender_name: string | null;
  lm_at: number | null;
  o_id: number | null;
  o_username: string | null;
  o_name: string | null;
  o_bio: string | null;
  o_color: number | null;
  o_bot: boolean | null;
  o_online: boolean | null;
  o_seen: number | null;
};

export async function GET() {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const res = await db.execute(sql`
    select c.id, c.type,
      case when c.type = 'private' then ou.display_name when c.type = 'saved' then 'Избранное' else c.title end as title,
      c.description, c.color, cm.pinned, cm.muted, cm.last_read_id,
      floor(extract(epoch from c.created_at) * 1000)::float8 as created_at,
      (select count(*)::int from messages m where m.chat_id = c.id and m.id > cm.last_read_id and m.sender_id <> ${me.id}) as unread,
      (select count(*)::int from chat_members x where x.chat_id = c.id) as members_count,
      lm.id as lm_id, lm.text as lm_text, lm.sender_id as lm_sender, lm.sender_name as lm_sender_name, lm.at as lm_at,
      ou.id as o_id, ou.username as o_username, ou.display_name as o_name, ou.bio as o_bio,
      ou.color as o_color, ou.is_bot as o_bot,
      (ou.is_bot or ou.last_seen > now() - interval '25 seconds') as o_online,
      floor(extract(epoch from ou.last_seen) * 1000)::float8 as o_seen
    from chat_members cm
    join chats c on c.id = cm.chat_id
    left join lateral (
      select m.id, m.text, m.sender_id, u.display_name as sender_name,
        floor(extract(epoch from m.created_at) * 1000)::float8 as at
      from messages m join users u on u.id = m.sender_id
      where m.chat_id = c.id order by m.id desc limit 1
    ) lm on true
    left join lateral (
      select u.* from users u
      where u.id = (case when c.type = 'private' then
        (case when split_part(c.private_key, ':', 1)::int = ${me.id}
              then split_part(c.private_key, ':', 2)::int
              else split_part(c.private_key, ':', 1)::int end) end)
      limit 1
    ) ou on true
    where cm.user_id = ${me.id}
  `);
  const rows = res.rows as unknown as Row[];
  const list = rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title ?? "Удалённый аккаунт",
    description: r.description,
    color: r.color,
    pinned: r.pinned,
    muted: r.muted,
    lastReadId: r.last_read_id,
    createdAt: r.created_at,
    unread: r.unread,
    membersCount: r.members_count,
    last: r.lm_id
      ? {
          id: r.lm_id,
          text: r.lm_text ?? "",
          senderId: r.lm_sender ?? 0,
          senderName: r.lm_sender_name ?? "",
          createdAt: r.lm_at ?? 0,
        }
      : null,
    other: r.o_id
      ? {
          id: r.o_id,
          username: r.o_username ?? "",
          displayName: r.o_name ?? "",
          bio: r.o_bio ?? "",
          color: r.o_color ?? 0,
          isBot: !!r.o_bot,
          online: !!r.o_online,
          lastSeen: r.o_seen ?? 0,
        }
      : null,
  }));
  return Response.json({ chats: list });
}

export async function POST(req: Request) {
  const me = await getCurrentUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => null);
  if (!b) return badRequest("Некорректный запрос");

  if (b.type === "private") {
    const userId = Number(b.userId);
    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    if (!target) return badRequest("Пользователь не найден");
    const chat = await getOrCreatePrivateChat(me.id, target.id);
    return Response.json({ id: chat.id });
  }

  if (b.type === "group") {
    const title = String(b.title ?? "").trim().slice(0, 60);
    if (!title) return badRequest("Введите название группы");
    const memberIds: number[] = Array.isArray(b.memberIds) ? b.memberIds.map(Number).filter(Number.isFinite) : [];
    const valid = memberIds.length
      ? await db.select({ id: users.id }).from(users).where(inArray(users.id, memberIds))
      : [];
    const [chat] = await db
      .insert(chats)
      .values({ type: "group", title, color: Math.floor(Math.random() * 7), createdBy: me.id })
      .returning();
    await db.insert(chatMembers).values([
      { chatId: chat.id, userId: me.id, role: "owner" },
      ...valid.filter((v) => v.id !== me.id).map((v) => ({ chatId: chat.id, userId: v.id })),
    ]);
    await insertMessage({ chatId: chat.id, senderId: me.id, text: `👋 Группа «${title}» создана` });
    return Response.json({ id: chat.id });
  }

  return badRequest("Неизвестный тип чата");
}
