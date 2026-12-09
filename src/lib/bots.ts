import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chatMembers, chats, users } from "@/db/schema";
import {
  clearTyping,
  getOrCreatePrivateChat,
  insertMessage,
  markRead,
  setTyping,
  type DbUser,
} from "@/lib/server";

const JOKES = [
  "— Почему программисты путают Хэллоуин и Рождество?\n— Потому что 31 Oct = 25 Dec.",
  "Заходит программист в бар, а там ни одного бага. Он сразу понял — это не его бар.",
  "Лучший способ ускорить код — выключить проверки. Лучший способ его сломать — тоже.",
  "Работает? Не трогай. Не работает? Тоже не трогай — до понедельника.",
  "Я бы рассказал шутку про UDP, но боюсь, что вы её не получите.",
];

function helperReply(text: string) {
  const cmd = text.trim().split(/\s+/)[0].toLowerCase();
  switch (cmd) {
    case "/start":
      return "Привет! Я бот-помощник 🤖\nНапишите /help, чтобы увидеть список команд.";
    case "/help":
      return "Доступные команды:\n/time — текущее время\n/joke — случайная шутка\n/dice — бросить кубик 🎲\n/flip — подбросить монетку\n/echo текст — повторю ваш текст";
    case "/time":
      return `🕒 Сейчас ${new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })} (МСК)`;
    case "/joke":
      return JOKES[Math.floor(Math.random() * JOKES.length)];
    case "/dice":
      return `🎲 Выпало: ${1 + Math.floor(Math.random() * 6)}`;
    case "/flip":
      return Math.random() < 0.5 ? "🪙 Орёл!" : "🪙 Решка!";
    case "/echo":
      return text.trim().slice(5).trim() || "Нечего повторять 🙂";
    default:
      return "Я понимаю только команды 🙂 Напишите /help.";
  }
}

export function scheduleBotReply(chatId: number, bot: DbUser, userText: string) {
  setTyping(chatId, bot.id, 3000);
  const delay = 700 + Math.random() * 900;
  setTimeout(async () => {
    try {
      const reply = bot.username === "echo_bot" ? userText : helperReply(userText);
      await insertMessage({ chatId, senderId: bot.id, text: reply.slice(0, 4000) });
      clearTyping(chatId, bot.id);
    } catch (e) {
      console.error("bot reply failed", e);
    }
  }, delay);
}

/* ---------- seed ---------- */

const gl = globalThis as unknown as { __tgSeeded?: boolean };

export async function ensureSeed() {
  if (gl.__tgSeeded) return;
  await db
    .insert(users)
    .values([
      {
        username: "helper_bot",
        displayName: "Помощник",
        bio: "Команды: /help, /time, /joke, /dice, /flip",
        color: 5,
        isBot: true,
        passwordHash: "!",
      },
      {
        username: "echo_bot",
        displayName: "Эхо-бот",
        bio: "Повторяю всё, что вы пишете",
        color: 3,
        isBot: true,
        passwordHash: "!",
      },
    ])
    .onConflictDoNothing();

  const created = await db
    .insert(chats)
    .values({
      type: "group",
      title: "Общий чат",
      description: "Публичная группа для всех пользователей мессенджера",
      color: 2,
      privateKey: "general",
    })
    .onConflictDoNothing()
    .returning();
  if (created[0]) {
    const [helper] = await db.select().from(users).where(eq(users.username, "helper_bot"));
    await insertMessage({
      chatId: created[0].id,
      senderId: helper.id,
      text: "Добро пожаловать в Общий чат! 👋 Здесь можно общаться со всеми пользователями.",
    });
  }
  gl.__tgSeeded = true;
}

export async function onboardUser(user: DbUser) {
  const [general] = await db.select().from(chats).where(eq(chats.privateKey, "general"));
  if (general) {
    await db
      .insert(chatMembers)
      .values({ chatId: general.id, userId: user.id, lastReadId: 0 })
      .onConflictDoNothing();
  }

  const bots = await db.select().from(users).where(eq(users.isBot, true));
  const helper = bots.find((b) => b.username === "helper_bot");
  const echo = bots.find((b) => b.username === "echo_bot");

  if (echo) {
    const c = await getOrCreatePrivateChat(user.id, echo.id);
    await db.insert(chatMembers).values({ chatId: c.id, userId: echo.id }).onConflictDoNothing();
    await insertMessage({ chatId: c.id, senderId: echo.id, text: "Я повторяю всё, что вы мне напишете 🦜" });
  }
  if (helper) {
    const c = await getOrCreatePrivateChat(user.id, helper.id);
    await db.insert(chatMembers).values({ chatId: c.id, userId: helper.id }).onConflictDoNothing();
    await insertMessage({
      chatId: c.id,
      senderId: helper.id,
      text: `Привет, ${user.displayName}! 🎉\nЭто демо-мессенджер в стиле Telegram. Напишите /help, чтобы увидеть команды, или найдите других пользователей через меню ☰ → Контакты.`,
    });
  }

  const saved = await getOrCreatePrivateChat(user.id, user.id);
  await insertMessage({
    chatId: saved.id,
    senderId: user.id,
    text: "📌 Это Избранное — сохраняйте сюда заметки, ссылки и пересланные сообщения.",
  });
  await markRead(saved.id, user.id);
}
