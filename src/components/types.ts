export type User = {
  id: number;
  username: string;
  displayName: string;
  bio: string;
  color: number;
  isBot: boolean;
  online: boolean;
  lastSeen: number;
};

export type Chat = {
  id: number;
  type: "private" | "group" | "saved";
  title: string;
  description: string;
  color: number;
  pinned: boolean;
  muted: boolean;
  lastReadId: number;
  createdAt: number;
  unread: number;
  membersCount: number;
  last: { id: number; text: string; senderId: number; senderName: string; createdAt: number } | null;
  other: User | null;
};

export type Reaction = { emoji: string; count: number; mine: boolean };

export type Message = {
  id: number;
  chatId: number;
  senderId: number;
  senderName: string;
  senderColor: number;
  text: string;
  replyToId: number | null;
  replyText: string | null;
  replySender: string | null;
  forwardedFrom: string | null;
  editedAt: number | null;
  createdAt: number;
  reactions: Reaction[];
};

export type Member = User & { role: string };
