export type LastSeenPrivacy = 'everyone' | 'contacts' | 'nobody';

export type ScreenId =
  | 'home'
  | 'chats'
  | 'contacts'
  | 'groups'
  | 'calls'
  | 'status'
  | 'whatsapp'
  | 'settings'
  | 'profile';

export interface UserPublic {
  uid: string;
  displayName: string;
  username: string;
  about?: string;
  avatarUrl?: string;
  isOnline: boolean;
  searchable: boolean;
  lastSeenPrivacy: LastSeenPrivacy;
  readReceiptsEnabled: boolean;
  publicKeyJwk?: string;
  lastSeen?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivate {
  uid: string;
  email?: string;
  phone?: string;
  phoneVerified: boolean;
  blockedUids: string[];
  whatsappNumber?: string;
  fcmEnabled: boolean;
  updatedAt?: unknown;
}

export type ChatType = 'direct' | 'group';

export interface Chat {
  id: string;
  type: ChatType;
  name?: string;
  description?: string;
  avatarUrl?: string;
  createdBy: string;
  memberIds: string[];
  adminIds: string[];
  e2eeEnabled: boolean;
  lastMessageText?: string;
  lastMessageType?: string;
  lastMessageSenderId?: string;
  lastMessageAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMember {
  uid: string;
  role: 'admin' | 'member';
  isTyping: boolean;
  typingAt?: unknown;
  lastReadAt?: unknown;
  updatedAt?: unknown;
}

export type MessageType = 'text' | 'image' | 'video' | 'document' | 'voice' | 'sticker' | 'e2ee';

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text?: string;
  encryptedPayload?: string;
  mediaUrl?: string;
  mediaName?: string;
  mediaSize?: number;
  voiceDurationSec?: number;
  replyToId?: string;
  replyToText?: string;
  replyToSender?: string;
  forwardedFrom?: string;
  isPinned: boolean;
  starredBy: string[];
  readBy: string[];
  deliveredTo: string[];
  edited: boolean;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StatusUpdate {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  type: 'text' | 'image';
  caption?: string;
  mediaUrl?: string;
  bgColor?: string;
  audience: 'everyone' | 'contacts';
  visibleTo: string[];
  viewedBy: string[];
  createdAt?: unknown;
}

export interface CallRecord {
  id: string;
  callerId: string;
  callerName: string;
  calleeId: string;
  calleeName: string;
  participantIds: string[];
  type: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  durationSec: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CloudBackup {
  uid: string;
  encryptedBackup: string;
  messageCount: number;
  chatCount: number;
  updatedAt?: unknown;
}

export interface SavedContact {
  id: string;
  ownerId: string;
  displayName: string;
  phone?: string;
  email?: string;
  linkedUid?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WhatsAppStatus {
  connected: boolean;
  authorized: boolean;
  mode: string;
  message?: string;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
  qualityRating?: string | null;
  businessAccountIdConfigured?: boolean;
}
