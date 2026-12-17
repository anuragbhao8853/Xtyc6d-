import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Flag,
  Forward,
  Lock,
  LockOpen,
  MessageCircle,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  PinOff,
  Reply,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Smile,
  Square,
  Star,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  computeSafetyFingerprint,
  decryptE2EEText,
  encryptE2EEText,
} from '../lib/crypto';
import {
  openContinueOnWhatsApp,
  openSmsComposer,
  shareAppInviteToPhone,
  shareMessageNative,
  shareToFacebook,
  shareToInstagram,
  shareToWhatsAppNative,
  uploadMediaFile,
} from '../lib/api';
import { Chat, ChatMember, Message, SavedContact, UserPublic } from '../types';

const EMOJI_PALETTE = [
  '😀', '😂', '🥹', '😍', '🔥', '🚀', '✨', '💚',
  '👍', '👏', '🙏', '🎉', '🤝', '🔒', '⚡', '🎯',
  '😎', '🤔', '🥳', '💯', '📸', '🎧', '🌍', '💬',
];

const STICKERS = [
  { id: 's1', label: 'Connect!', symbol: '⚡ CONNECT' },
  { id: 's2', label: 'Encrypted', symbol: '🛡️ SECURE' },
  { id: 's3', label: 'On my way', symbol: '🚀 ON MY WAY' },
  { id: 's4', label: 'Awesome', symbol: '✨ AWESOME' },
  { id: 's5', label: 'Emerald Vibe', symbol: '💚 VIBES' },
  { id: 's6', label: 'Deal Done', symbol: '🤝 DONE' },
];

interface ChatRoomProps {
  chat: Chat;
  currentUser: UserPublic;
  allUsers: UserPublic[];
  savedContact?: SavedContact;
  allChats: Chat[];
  blockedUids: string[];
  onBackMobile?: () => void;
  onStartCall: (peer: UserPublic, type: 'voice' | 'video') => void;
  onOpenLinkedChat?: (sc: SavedContact) => Promise<void>;
  onCheckContactJoined?: (sc: SavedContact) => Promise<SavedContact>;
  onToggleBlockUser: (targetUid: string) => Promise<void>;
  onReportUser: (targetUid: string, reason: string) => Promise<void>;
}

function formatTime(ts: unknown): string {
  if (!ts) return '';
  try {
    const d =
      typeof (ts as { toDate?: () => Date }).toDate === 'function'
        ? (ts as { toDate: () => Date }).toDate()
        : new Date(ts as string | number);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const ChatRoom: React.FC<ChatRoomProps> = ({
  chat,
  currentUser,
  allUsers,
  savedContact,
  allChats,
  blockedUids,
  onBackMobile,
  onStartCall,
  onOpenLinkedChat,
  onCheckContactJoined,
  onToggleBlockUser,
  onReportUser,
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [membersState, setMembersState] = useState<ChatMember[]>([]);
  const [textInput, setTextInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showStarredOnly, setShowStarredOnly] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<string | null>(null);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [safetyCode, setSafetyCode] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkingJoined, setCheckingJoined] = useState(false);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [shareSearch, setShareSearch] = useState('');
  const [sharedChatIds, setSharedChatIds] = useState<Record<string, boolean>>({});
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordSecRef = useRef(0);

  // Group management state
  const [editGroupName, setEditGroupName] = useState(chat.name || '');
  const [editGroupDesc, setEditGroupDesc] = useState(chat.description || '');
  const [reportText, setReportText] = useState('');
  const [showReportBox, setShowReportBox] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const peerUser = useMemo(() => {
    if (chat.type !== 'direct') return undefined;
    const peerId = chat.memberIds.find((id) => id !== currentUser.uid);
    if (!peerId) return undefined;
    return allUsers.find((u) => u.uid === peerId);
  }, [chat, allUsers, currentUser.uid]);

  const isPeerBlocked = peerUser ? blockedUids.includes(peerUser.uid) : false;
  const isAdmin = chat.adminIds.includes(currentUser.uid);

  const chatTitle =
    chat.type === 'group'
      ? chat.name || 'Group Chat'
      : peerUser?.displayName || savedContact?.displayName || chat.name || 'Direct Chat';

  useEffect(() => {
    setEditGroupName(chat.name || '');
    setEditGroupDesc(chat.description || '');
    setInfoNotice(null);
  }, [chat.id, chat.name, chat.description]);

  // Subscribe to messages
  useEffect(() => {
    const pathStr = `chats/${chat.id}/messages`;
    const q = query(
      collection(db, 'chats', chat.id, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Message);
        setMessages(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, pathStr);
      }
    );
    return unsub;
  }, [chat.id]);

  // Subscribe to typing/member states
  useEffect(() => {
    const pathStr = `chats/${chat.id}/members`;
    const q = query(collection(db, 'chats', chat.id, 'members'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMembersState(snap.docs.map((d) => d.data() as ChatMember));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, pathStr);
      }
    );
    return unsub;
  }, [chat.id]);

  // Decrypt E2EE messages in memory
  useEffect(() => {
    if (chat.type !== 'direct' || !peerUser?.publicKeyJwk) return;
    let cancelled = false;
    const peerKey = peerUser.publicKeyJwk;

    async function decryptBatch() {
      const updates: Record<string, string> = {};
      for (const msg of messages) {
        if (msg.type === 'e2ee' && msg.encryptedPayload && !msg.deleted) {
          try {
            const plain = await decryptE2EEText(msg.encryptedPayload, currentUser.uid, peerKey);
            updates[msg.id] = plain;
          } catch {
            updates[msg.id] = 'Encrypted message (key changed on device)';
          }
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setDecryptedMap((prev) => ({ ...prev, ...updates }));
      }
    }
    decryptBatch();
    return () => {
      cancelled = true;
    };
  }, [messages, chat.type, peerUser?.publicKeyJwk, currentUser.uid]);

  // Mark incoming messages as delivered & read
  useEffect(() => {
    if (!currentUser.readReceiptsEnabled) return;
    const unread = messages.filter(
      (m) =>
        m.senderId !== currentUser.uid &&
        (!m.readBy.includes(currentUser.uid) || !m.deliveredTo.includes(currentUser.uid))
    );
    if (unread.length === 0) return;

    const batchSlice = unread.slice(-10);
    batchSlice.forEach(async (m) => {
      const msgRef = doc(db, 'chats', chat.id, 'messages', m.id);
      try {
        await updateDoc(msgRef, {
          deliveredTo: arrayUnion(currentUser.uid),
          readBy: arrayUnion(currentUser.uid),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore race condition if message deleted concurrently
      }
    });
  }, [messages, chat.id, currentUser.uid, currentUser.readReceiptsEnabled]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const setTypingStatus = async (isTyping: boolean) => {
    const memberRef = doc(db, 'chats', chat.id, 'members', currentUser.uid);
    try {
      await setDoc(
        memberRef,
        {
          uid: currentUser.uid,
          role: isAdmin ? 'admin' : 'member',
          isTyping,
          typingAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // Non-critical typing indicator failure
    }
  };

  const handleInputChange = (val: string) => {
    setTextInput(val);
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    if (val.trim().length > 0) {
      setTypingStatus(true);
      typingTimeoutRef.current = window.setTimeout(() => {
        setTypingStatus(false);
      }, 2400);
    } else {
      setTypingStatus(false);
    }
  };

  const typingPeers = useMemo(() => {
    return membersState
      .filter((m) => m.uid !== currentUser.uid && m.isTyping)
      .map((m) => allUsers.find((u) => u.uid === m.uid)?.displayName || 'Someone');
  }, [membersState, currentUser.uid, allUsers]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.isPinned && !m.deleted),
    [messages]
  );

  const visibleMessages = useMemo(() => {
    return messages.filter((m) => {
      if (showStarredOnly && !m.starredBy.includes(currentUser.uid)) return false;
      if (searchQuery.trim()) {
        const display = m.type === 'e2ee' ? decryptedMap[m.id] || '' : m.text || m.mediaName || '';
        return display.toLowerCase().includes(searchQuery.toLowerCase());
      }
      return true;
    });
  }, [messages, showStarredOnly, searchQuery, decryptedMap, currentUser.uid]);

  const sendMessage = async (payload: {
    type: Message['type'];
    text?: string;
    mediaUrl?: string;
    mediaName?: string;
    mediaSize?: number;
    voiceDurationSec?: number;
    forwardedFrom?: string;
  }) => {
    if (isPeerBlocked) {
      setUploadError('Unblock this contact before sending messages.');
      return;
    }

    // Handle Edit mode
    if (editingMsg && payload.type === 'text' && payload.text) {
      const msgRef = doc(db, 'chats', chat.id, 'messages', editingMsg.id);
      try {
        let updatedEncrypted = editingMsg.encryptedPayload || '';
        let updatedText = payload.text.slice(0, 4000);
        if (editingMsg.type === 'e2ee' && peerUser?.publicKeyJwk) {
          updatedEncrypted = await encryptE2EEText(
            updatedText,
            currentUser.uid,
            peerUser.publicKeyJwk
          );
          updatedText = '';
        }
        await updateDoc(msgRef, {
          text: updatedText,
          encryptedPayload: updatedEncrypted,
          edited: true,
          updatedAt: serverTimestamp(),
        });
        setEditingMsg(null);
        setTextInput('');
        setTypingStatus(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}/messages/${editingMsg.id}`);
      }
      return;
    }

    const msgRef = doc(collection(db, 'chats', chat.id, 'messages'));
    let finalType = payload.type;
    let finalText = (payload.text || '').slice(0, 4000);
    let encryptedPayload = '';

    if (
      payload.type === 'text' &&
      chat.e2eeEnabled &&
      chat.type === 'direct' &&
      peerUser?.publicKeyJwk &&
      finalText
    ) {
      try {
        encryptedPayload = await encryptE2EEText(
          finalText,
          currentUser.uid,
          peerUser.publicKeyJwk
        );
        finalType = 'e2ee';
        finalText = '';
      } catch {
        // Fall back to standard TLS-encrypted Firestore text if peer key is invalid
      }
    }

    const msgDoc: Record<string, unknown> = {
      id: msgRef.id,
      chatId: chat.id,
      senderId: currentUser.uid,
      senderName: currentUser.displayName,
      type: finalType,
      text: finalText,
      encryptedPayload,
      mediaUrl: payload.mediaUrl || '',
      mediaName: payload.mediaName || '',
      mediaSize: payload.mediaSize || 0,
      voiceDurationSec: payload.voiceDurationSec || 0,
      replyToId: replyTo?.id || '',
      replyToText: replyTo
        ? (replyTo.type === 'e2ee' ? decryptedMap[replyTo.id] || 'Encrypted message' : replyTo.text || replyTo.mediaName || replyTo.type).slice(0, 300)
        : '',
      replyToSender: replyTo?.senderName || '',
      forwardedFrom: payload.forwardedFrom || '',
      isPinned: false,
      starredBy: [],
      readBy: [currentUser.uid],
      deliveredTo: [currentUser.uid],
      edited: false,
      deleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(msgRef, msgDoc);
      const preview =
        finalType === 'e2ee'
          ? 'Encrypted message'
          : finalType === 'voice'
            ? 'Voice message'
            : finalType === 'image'
              ? 'Photo'
              : finalType === 'video'
                ? 'Video'
                : finalType === 'document'
                  ? `Document · ${payload.mediaName || 'File'}`
                  : finalText.slice(0, 120);

      await updateDoc(doc(db, 'chats', chat.id), {
        lastMessageText: preview,
        lastMessageType: finalType,
        lastMessageSenderId: currentUser.uid,
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setTextInput('');
      setReplyTo(null);
      setShowEmojiPicker(false);
      setTypingStatus(false);

      // Silently upgrade to live 2-way in-app chat if the contact joined ANURAG CHAT
      if (chat.type === 'direct' && !peerUser && savedContact?.phone && onCheckContactJoined) {
        const checkedContact = await onCheckContactJoined(savedContact).catch(() => savedContact);
        if (checkedContact.linkedUid && onOpenLinkedChat) {
          await onOpenLinkedChat(checkedContact);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chats/${chat.id}/messages/${msgRef.id}`);
    }
  };

  const handleSubmitText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    await sendMessage({ type: 'text', text: textInput.trim() });
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name);
      const msgType: Message['type'] = uploaded.mimeType.startsWith('image/')
        ? 'image'
        : uploaded.mimeType.startsWith('video/')
          ? 'video'
          : uploaded.mimeType.startsWith('audio/')
            ? 'voice'
            : 'document';
      await sendMessage({
        type: msgType,
        mediaUrl: uploaded.url,
        mediaName: uploaded.name,
        mediaSize: uploaded.size,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const startVoiceRecording = async () => {
    setUploadError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordSecRef.current = 0;
      setRecordSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 500) return;
        setUploading(true);
        try {
          const uploaded = await uploadMediaFile(blob, `voice_${Date.now()}.webm`);
          await sendMessage({
            type: 'voice',
            mediaUrl: uploaded.url,
            mediaName: uploaded.name,
            mediaSize: uploaded.size,
            voiceDurationSec: Math.max(1, recordSecRef.current),
          });
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : 'Voice upload failed');
        } finally {
          setUploading(false);
        }
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        recordSecRef.current += 1;
        setRecordSec(recordSecRef.current);
      }, 1000);
    } catch {
      setUploadError('Microphone access was denied or is unavailable on this device.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleTogglePin = async (msg: Message) => {
    try {
      await updateDoc(doc(db, 'chats', chat.id, 'messages', msg.id), {
        isPinned: !msg.isPinned,
        updatedAt: serverTimestamp(),
      });
      setActiveMenuMsgId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}/messages/${msg.id}`);
    }
  };

  const handleToggleStar = async (msg: Message) => {
    const isStarred = msg.starredBy.includes(currentUser.uid);
    try {
      await updateDoc(doc(db, 'chats', chat.id, 'messages', msg.id), {
        starredBy: isStarred ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid),
        updatedAt: serverTimestamp(),
      });
      setActiveMenuMsgId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}/messages/${msg.id}`);
    }
  };

  const handleDeleteMessage = async (msg: Message) => {
    try {
      await updateDoc(doc(db, 'chats', chat.id, 'messages', msg.id), {
        text: 'This message was deleted',
        encryptedPayload: '',
        deleted: true,
        updatedAt: serverTimestamp(),
      });
      setActiveMenuMsgId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}/messages/${msg.id}`);
    }
  };

  const openShareSheet = (msg: Message) => {
    setForwardMsg(msg);
    setShareSearch('');
    setSharedChatIds({});
    setShareFeedback(null);
    setActiveMenuMsgId(null);
  };

  const getShareableMessageContent = (msg: Message) => {
    const rawText =
      msg.type === 'e2ee'
        ? decryptedMap[msg.id] || 'Encrypted message from ANURAG CHAT'
        : msg.text || msg.mediaName || '';
    const absoluteMediaUrl =
      msg.mediaUrl && msg.mediaUrl.startsWith('/')
        ? `${window.location.origin}${msg.mediaUrl}`
        : msg.mediaUrl || '';
    return {
      text: rawText.trim(),
      mediaUrl: absoluteMediaUrl,
    };
  };

  const handleForwardToChat = async (targetChat: Chat) => {
    if (!forwardMsg) return;
    const rawText =
      forwardMsg.type === 'e2ee'
        ? decryptedMap[forwardMsg.id] || 'Forwarded message'
        : forwardMsg.text || '';
    const msgRef = doc(collection(db, 'chats', targetChat.id, 'messages'));
    try {
      await setDoc(msgRef, {
        id: msgRef.id,
        chatId: targetChat.id,
        senderId: currentUser.uid,
        senderName: currentUser.displayName,
        type: forwardMsg.type === 'e2ee' ? 'text' : forwardMsg.type,
        text: rawText.slice(0, 4000),
        encryptedPayload: '',
        mediaUrl: forwardMsg.mediaUrl || '',
        mediaName: forwardMsg.mediaName || '',
        mediaSize: forwardMsg.mediaSize || 0,
        voiceDurationSec: forwardMsg.voiceDurationSec || 0,
        replyToId: '',
        replyToText: '',
        replyToSender: '',
        forwardedFrom: forwardMsg.senderName,
        isPinned: false,
        starredBy: [],
        readBy: [currentUser.uid],
        deliveredTo: [currentUser.uid],
        edited: false,
        deleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chats', targetChat.id), {
        lastMessageText: `Forwarded · ${rawText.slice(0, 80) || forwardMsg.mediaName || forwardMsg.type}`,
        lastMessageType: forwardMsg.type,
        lastMessageSenderId: currentUser.uid,
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSharedChatIds((prev) => ({ ...prev, [targetChat.id]: true }));
      setShareFeedback('Message shared to chat.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chats/${targetChat.id}/messages/${msgRef.id}`);
    }
  };

  const handleToggleE2EE = async () => {
    try {
      await updateDoc(doc(db, 'chats', chat.id), {
        e2eeEnabled: !chat.e2eeEnabled,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
    }
  };

  const handleOpenSafetyNumber = async () => {
    if (!currentUser.publicKeyJwk || !peerUser?.publicKeyJwk) {
      setSafetyCode('Both participants must sign in once to exchange ECDH P-256 public keys.');
    } else {
      const code = await computeSafetyFingerprint(currentUser.publicKeyJwk, peerUser.publicKeyJwk);
      setSafetyCode(code);
    }
    setShowSafetyModal(true);
  };

  const handleUpdateGroupMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editGroupName.trim()) return;
    try {
      await updateDoc(doc(db, 'chats', chat.id), {
        name: editGroupName.trim().slice(0, 100),
        description: editGroupDesc.trim().slice(0, 240),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
    }
  };

  const handleAddMember = async (uid: string) => {
    if (!isAdmin || chat.memberIds.includes(uid)) return;
    try {
      await updateDoc(doc(db, 'chats', chat.id), {
        memberIds: arrayUnion(uid),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
    }
  };

  const handleRemoveMember = async (uid: string) => {
    if (!isAdmin || uid === chat.createdBy) return;
    try {
      await updateDoc(doc(db, 'chats', chat.id), {
        memberIds: arrayRemove(uid),
        adminIds: arrayRemove(uid),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
    }
  };

  const handleToggleAdminRole = async (uid: string) => {
    if (!isAdmin || uid === chat.createdBy) return;
    const isTargetAdmin = chat.adminIds.includes(uid);
    try {
      await updateDoc(doc(db, 'chats', chat.id), {
        adminIds: isTargetAdmin ? arrayRemove(uid) : arrayUnion(uid),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!peerUser || reportText.trim().length < 3) return;
    await onReportUser(peerUser.uid, reportText.trim());
    setReportText('');
    setShowReportBox(false);
  };

  return (
    <div className="flex flex-col h-full bg-zinc-50 dark:bg-[#050807] relative overflow-hidden">
      {/* Chat Top Header */}
      <header className="h-16 px-4 border-b border-zinc-200 dark:border-emerald-500/15 bg-white/90 dark:bg-[#080d0b]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Back to chats"
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-emerald-950/50"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowInfoDrawer(!showInfoDrawer)}
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <div className="relative shrink-0">
              {peerUser?.avatarUrl ? (
                <img
                  src={peerUser.avatarUrl}
                  alt={chatTitle}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-2xl object-cover border border-emerald-500/25"
                />
              ) : (
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm">
                  {chat.type === 'group' ? <Users className="w-5 h-5" /> : chatTitle.slice(0, 2).toUpperCase()}
                </div>
              )}
              {peerUser?.isOnline && peerUser.lastSeenPrivacy !== 'nobody' && (
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#080d0b]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="font-display font-bold text-sm sm:text-base truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                  {chatTitle}
                </h2>
                {chat.e2eeEnabled && <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {typingPeers.length > 0
                  ? `${typingPeers.join(', ')} typing...`
                  : chat.type === 'group'
                    ? `${chat.memberIds.length} members · Tap for group info`
                    : peerUser
                      ? peerUser.isOnline && peerUser.lastSeenPrivacy !== 'nobody'
                        ? 'Online'
                        : peerUser.lastSeenPrivacy === 'nobody'
                          ? 'Encrypted private chat'
                          : peerUser.lastSeen
                            ? `Last seen ${formatTime(peerUser.lastSeen)}`
                            : 'Offline'
                      : chat.id.startsWith('otp_')
                        ? 'Official OTP & security alerts'
                        : savedContact
                          ? `${savedContact.phone || 'Saved contact'}${
                              savedContact.linkedUid ? ' · On ANURAG CHAT' : ''
                            }`
                          : 'Private chat'}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {peerUser && (
            <>
              <button
                type="button"
                onClick={() => onStartCall(peerUser, 'voice')}
                aria-label="Start voice call"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-emerald-950/40 text-zinc-600 dark:text-zinc-300"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onStartCall(peerUser, 'video')}
                aria-label="Start video call"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-emerald-950/40 text-zinc-600 dark:text-zinc-300"
              >
                <Video className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowSearch(!showSearch)}
            aria-label="Search messages"
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors ${
              showSearch
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'hover:bg-zinc-100 dark:hover:bg-emerald-950/40 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowStarredOnly(!showStarredOnly)}
            aria-label="Filter starred messages"
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors ${
              showStarredOnly
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'hover:bg-zinc-100 dark:hover:bg-emerald-950/40 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <Star className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowInfoDrawer(!showInfoDrawer)}
            aria-label="Chat details"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-emerald-950/40 text-zinc-600 dark:text-zinc-300"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Search Bar */}
      {showSearch && (
        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#080d0b] flex items-center gap-2 shrink-0">
          <Search className="w-4 h-4 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search messages in this conversation..."
            className="flex-1 bg-transparent text-sm focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Pinned Messages Banner */}
      {pinnedMessages.length > 0 && (
        <div className="px-4 py-2 border-b border-emerald-500/20 bg-emerald-500/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Pin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
              Pinned
            </span>
            <span className="truncate text-zinc-700 dark:text-zinc-300">
              {pinnedMessages[pinnedMessages.length - 1].type === 'e2ee'
                ? decryptedMap[pinnedMessages[pinnedMessages.length - 1].id] || 'Encrypted message'
                : pinnedMessages[pinnedMessages.length - 1].text ||
                  pinnedMessages[pinnedMessages.length - 1].mediaName ||
                  'Pinned media'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleTogglePin(pinnedMessages[pinnedMessages.length - 1])}
            className="text-xs text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
          >
            Unpin
          </button>
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-3">
        {chat.type === 'direct' && chat.e2eeEnabled && (
          <div className="max-w-md mx-auto text-center py-2.5 px-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
            End-to-end encryption is active with ECDH P-256 + AES-256-GCM.
            <button
              type="button"
              onClick={handleOpenSafetyNumber}
              className="ml-1.5 underline font-semibold"
            >
              Verify safety number
            </button>
          </div>
        )}

        {visibleMessages.length === 0 && (
          <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {showStarredOnly
              ? 'No starred messages in this conversation.'
              : 'No messages yet. Say hello or share media below.'}
          </div>
        )}

        {visibleMessages.map((msg) => {
          const isMine = msg.senderId === currentUser.uid;
          const displayText =
            msg.deleted
              ? 'This message was deleted'
              : msg.type === 'e2ee'
                ? decryptedMap[msg.id] || 'Decrypting...'
                : msg.text || '';
          const isReadByPeer = msg.readBy.some((id) => id !== currentUser.uid);
          const isDeliveredToPeer = msg.deliveredTo.some((id) => id !== currentUser.uid);
          const isStarred = msg.starredBy.includes(currentUser.uid);

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
            >
              <div className="group relative max-w-[85%] sm:max-w-[70%]">
                <div
                  className={`rounded-2xl px-4 py-2.5 shadow-sm transition-colors ${
                    isMine
                      ? 'bg-emerald-600 text-white rounded-br-sm'
                      : 'bg-white dark:bg-[#0d1713] border border-zinc-200 dark:border-emerald-500/20 text-zinc-900 dark:text-zinc-100 rounded-bl-sm'
                  }`}
                >
                  {chat.type === 'group' && !isMine && (
                    <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mb-1">
                      {msg.senderName}
                    </div>
                  )}

                  {msg.forwardedFrom && !msg.deleted && (
                    <div
                      className={`text-[11px] mb-1 flex items-center gap-1 ${
                        isMine ? 'text-emerald-100' : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      <Forward className="w-3 h-3" />
                      <span>Forwarded from {msg.forwardedFrom}</span>
                    </div>
                  )}

                  {msg.replyToText && !msg.deleted && (
                    <div
                      className={`mb-2 px-3 py-1.5 rounded-xl text-xs ${
                        isMine
                          ? 'bg-black/20 text-emerald-50'
                          : 'bg-zinc-100 dark:bg-black/30 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      <div className="font-semibold text-[11px]">{msg.replyToSender}</div>
                      <div className="truncate">{msg.replyToText}</div>
                    </div>
                  )}

                  {/* Media Content */}
                  {!msg.deleted && msg.type === 'image' && msg.mediaUrl && (
                    <a
                      href={msg.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block mb-1.5 overflow-hidden rounded-xl"
                    >
                      <img
                        src={msg.mediaUrl}
                        alt={msg.mediaName || 'Shared image'}
                        referrerPolicy="no-referrer"
                        className="max-h-72 w-auto rounded-xl object-cover"
                      />
                    </a>
                  )}

                  {!msg.deleted && msg.type === 'video' && msg.mediaUrl && (
                    <video
                      src={msg.mediaUrl}
                      controls
                      className="max-h-72 rounded-xl mb-1.5 w-full bg-black"
                    />
                  )}

                  {!msg.deleted && msg.type === 'voice' && msg.mediaUrl && (
                    <div className="flex items-center gap-2 py-1">
                      <audio src={msg.mediaUrl} controls className="h-9 max-w-[230px]" />
                    </div>
                  )}

                  {!msg.deleted && msg.type === 'document' && msg.mediaUrl && (
                    <a
                      href={msg.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl mb-1 ${
                        isMine ? 'bg-black/20' : 'bg-zinc-100 dark:bg-black/30'
                      }`}
                    >
                      <FileText className="w-5 h-5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{msg.mediaName || 'Document'}</div>
                        <div className="text-[11px] opacity-80">
                          {msg.mediaSize ? `${Math.round(msg.mediaSize / 1024)} KB` : 'Open file'}
                        </div>
                      </div>
                    </a>
                  )}

                  {!msg.deleted && msg.type === 'sticker' && (
                    <div className="py-2 px-3 rounded-xl bg-black/15 font-display font-bold text-base tracking-wide">
                      {displayText}
                    </div>
                  )}

                  {displayText && msg.type !== 'sticker' && (
                    <p
                      className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        msg.deleted ? 'italic opacity-75' : ''
                      }`}
                    >
                      {displayText}
                    </p>
                  )}

                  <div
                    className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${
                      isMine ? 'text-emerald-100/90' : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {msg.type === 'e2ee' && <Lock className="w-2.5 h-2.5" />}
                    {msg.isPinned && <Pin className="w-2.5 h-2.5" />}
                    {isStarred && <Star className="w-2.5 h-2.5 fill-current" />}
                    {msg.edited && !msg.deleted && <span>Edited</span>}
                    <span>{formatTime(msg.createdAt)}</span>
                    {isMine && (
                      <span>
                        {isReadByPeer ? (
                          <CheckCheck className="w-3.5 h-3.5 text-emerald-200" />
                        ) : isDeliveredToPeer ? (
                          <CheckCheck className="w-3.5 h-3.5 opacity-75" />
                        ) : (
                          <Check className="w-3.5 h-3.5 opacity-75" />
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {/* Quick Share & Action Trigger */}
                {!msg.deleted && (
                  <div
                    className={`mt-1 flex items-center gap-1.5 ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openShareSheet(msg)}
                      aria-label="Share message"
                      className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg text-zinc-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Share</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMenuMsgId(activeMenuMsgId === msg.id ? null : msg.id)}
                      aria-label="Message actions"
                      className="text-[11px] px-2 py-0.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
                    >
                      Options
                    </button>
                  </div>
                )}

                {/* Message Action Popover */}
                {activeMenuMsgId === msg.id && !msg.deleted && (
                  <div
                    className={`mt-1 z-30 w-52 rounded-2xl border border-zinc-200 dark:border-emerald-500/25 bg-white dark:bg-[#0b120f] shadow-xl p-1.5 text-xs ${
                      isMine ? 'ml-auto' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(msg);
                        setActiveMenuMsgId(null);
                      }}
                      className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/50"
                    >
                      <Reply className="w-3.5 h-3.5" /> Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => openShareSheet(msg)}
                      className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                    >
                      <Share2 className="w-3.5 h-3.5" /> Share / Forward
                    </button>
                    {displayText && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(displayText).catch(() => {});
                          setCopiedId(msg.id);
                          setTimeout(() => setCopiedId(null), 1500);
                          setActiveMenuMsgId(null);
                        }}
                        className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/50"
                      >
                        <Copy className="w-3.5 h-3.5" /> {copiedId === msg.id ? 'Copied' : 'Copy text'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleTogglePin(msg)}
                      className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/50"
                    >
                      {msg.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      {msg.isPinned ? 'Unpin' : 'Pin message'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStar(msg)}
                      className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/50"
                    >
                      <Star className="w-3.5 h-3.5" /> {isStarred ? 'Unstar' : 'Star message'}
                    </button>
                    {isMine && (msg.type === 'text' || msg.type === 'e2ee') && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsg(msg);
                          setTextInput(displayText);
                          setActiveMenuMsgId(null);
                        }}
                        className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/50"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                    )}
                    {(isMine || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(msg)}
                        className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Upload Error Notice */}
      {uploadError && (
        <div className="mx-4 mb-2 px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-500 flex items-center justify-between">
          <span>{uploadError}</span>
          <button type="button" onClick={() => setUploadError(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Reply / Edit Context Bar */}
      {(replyTo || editingMsg) && (
        <div className="px-4 py-2 border-t border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#080d0b] flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
            </span>
            <p className="truncate text-zinc-500 dark:text-zinc-400">
              {editingMsg
                ? editingMsg.type === 'e2ee'
                  ? decryptedMap[editingMsg.id]
                  : editingMsg.text
                : replyTo?.type === 'e2ee'
                  ? decryptedMap[replyTo.id] || 'Encrypted message'
                  : replyTo?.text || replyTo?.mediaName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              setTextInput('');
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Emoji & Sticker Tray */}
      {showEmojiPicker && (
        <div className="px-4 py-3 border-t border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#080d0b] space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {EMOJI_PALETTE.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setTextInput((prev) => prev + emoji)}
                className="w-9 h-9 rounded-lg hover:bg-zinc-100 dark:hover:bg-emerald-950/50 text-lg flex items-center justify-center"
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-200 dark:border-emerald-500/10">
            {STICKERS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => sendMessage({ type: 'sticker', text: st.symbol })}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-bold text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20"
              >
                {st.symbol}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Composer Bar */}
      <form
        onSubmit={handleSubmitText}
        className="p-3 border-t border-zinc-200 dark:border-emerald-500/15 bg-white/95 dark:bg-[#080d0b]/95 backdrop-blur-md flex items-center gap-2 shrink-0"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*,audio/*,.pdf,.txt"
          onChange={handleFileSelected}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => setShowEmojiPicker(!showEmojiPicker)}
          aria-label="Emoji and stickers"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-emerald-950/40 shrink-0"
        >
          <Smile className="w-5 h-5" />
        </button>
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach photo, video, or document"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-emerald-950/40 shrink-0"
        >
          <Paperclip className="w-5 h-5" />
        </button>

        {recording ? (
          <div className="flex-1 min-h-[44px] px-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-between text-sm text-red-500">
            <span className="font-medium tabular-nums">Recording voice · {recordSec}s</span>
            <button
              type="button"
              onClick={stopVoiceRecording}
              className="px-3 py-1 rounded-xl bg-red-500 text-white text-xs font-semibold flex items-center gap-1"
            >
              <Square className="w-3 h-3 fill-current" /> Stop & Send
            </button>
          </div>
        ) : (
          <input
            type="text"
            value={textInput}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder={
              uploading
                ? 'Uploading media...'
                : chat.e2eeEnabled && chat.type === 'direct' && peerUser
                  ? 'Message (End-to-End Encrypted)...'
                  : 'Write a message...'
            }
            disabled={uploading || isPeerBlocked}
            className="flex-1 min-h-[44px] px-4 rounded-2xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
          />
        )}

        {textInput.trim() ? (
          <button
            type="submit"
            disabled={uploading}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={recording ? stopVoiceRecording : startVoiceRecording}
            aria-label="Record voice message"
            className={`min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center transition-colors shrink-0 ${
              recording
                ? 'bg-red-500 text-white'
                : 'bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600/25'
            }`}
          >
            <Mic className="w-5 h-5" />
          </button>
        )}
      </form>

      {/* Info / Group Admin / Security Drawer */}
      {showInfoDrawer && (
        <aside className="absolute inset-y-0 right-0 w-full sm:w-96 z-40 border-l border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#080d0b] shadow-2xl flex flex-col">
          <div className="h-16 px-5 border-b border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between">
            <h3 className="font-display font-bold text-base">
              {chat.type === 'group' ? 'Group Details & Admins' : 'Contact & Encryption'}
            </h3>
            <button
              type="button"
              onClick={() => setShowInfoDrawer(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {chat.type === 'direct' && peerUser && (
              <>
                <div className="text-center">
                  <div className="w-20 h-20 mx-auto rounded-3xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-2xl font-bold text-emerald-500 overflow-hidden">
                    {peerUser.avatarUrl ? (
                      <img
                        src={peerUser.avatarUrl}
                        alt={peerUser.displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      peerUser.displayName.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <h4 className="mt-3 text-lg font-bold">{peerUser.displayName}</h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">@{peerUser.username}</p>
                  {peerUser.about && (
                    <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{peerUser.about}</p>
                  )}
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleToggleE2EE}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-emerald-950/30"
                  >
                    <span className="flex items-center gap-2.5">
                      {chat.e2eeEnabled ? <Lock className="w-4 h-4 text-emerald-500" /> : <LockOpen className="w-4 h-4" />}
                      End-to-End Encryption
                    </span>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      {chat.e2eeEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenSafetyNumber}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-emerald-950/30"
                  >
                    <span className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      Verify Safety Number
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openContinueOnWhatsApp(
                        undefined,
                        `Hi ${peerUser.displayName}, continuing our conversation from ANURAG CHAT.`
                      )
                    }
                    className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-2"
                  >
                    <Share2 className="w-4 h-4" />
                    Continue on WhatsApp
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleBlockUser(peerUser.uid)}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-red-500/25 text-red-500 hover:bg-red-500/10 text-sm font-medium flex items-center justify-center gap-2"
                  >
                    <Ban className="w-4 h-4" />
                    {isPeerBlocked ? 'Unblock Contact' : 'Block Contact'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowReportBox(!showReportBox)}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 text-zinc-600 dark:text-zinc-300 text-sm font-medium flex items-center justify-center gap-2"
                  >
                    <Flag className="w-4 h-4" />
                    Report User
                  </button>

                  {showReportBox && (
                    <form onSubmit={handleSubmitReport} className="space-y-2 pt-2">
                      <textarea
                        value={reportText}
                        onChange={(e) => setReportText(e.target.value)}
                        placeholder="Describe reason for report..."
                        rows={3}
                        className="w-full p-3 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-xs"
                      />
                      <button
                        type="submit"
                        className="w-full min-h-[40px] rounded-xl bg-red-600 text-white text-xs font-semibold"
                      >
                        Submit Safety Report
                      </button>
                    </form>
                  )}
                </div>
              </>
            )}

            {chat.type === 'direct' && !peerUser && savedContact && (
              <>
                <div className="text-center">
                  <div className="w-20 h-20 mx-auto rounded-3xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-2xl font-bold text-emerald-500">
                    {savedContact.displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <h4 className="mt-3 text-lg font-bold">{savedContact.displayName}</h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {savedContact.phone || savedContact.email || 'Saved contact'}
                  </p>
                  {savedContact.notes && (
                    <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">
                      {savedContact.notes}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                  All messages, media, and voice notes you send here are saved in your ANURAG CHAT
                  conversation. Once this contact joins ANURAG CHAT with their matching phone number,
                  they can connect directly.
                </div>

                {savedContact.phone && (
                  <div className="space-y-2.5">
                    {!savedContact.linkedUid && onCheckContactJoined && (
                      <button
                        type="button"
                        disabled={checkingJoined}
                        onClick={async () => {
                          setCheckingJoined(true);
                          setInfoNotice(null);
                          try {
                            const updated = await onCheckContactJoined(savedContact);
                            if (updated.linkedUid && onOpenLinkedChat) {
                              setInfoNotice(`${savedContact.displayName} joined ANURAG CHAT! Syncing now...`);
                              await onOpenLinkedChat(updated);
                            } else {
                              setInfoNotice(`${savedContact.displayName} hasn't joined ANURAG CHAT yet.`);
                            }
                          } finally {
                            setCheckingJoined(false);
                          }
                        }}
                        className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/25 font-semibold text-sm hover:bg-zinc-100 dark:hover:bg-emerald-950/40 disabled:opacity-60"
                      >
                        {checkingJoined ? 'Checking...' : 'Check if Joined ANURAG CHAT'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await shareAppInviteToPhone(
                          savedContact.displayName,
                          savedContact.phone
                        );
                        setInfoNotice(
                          res === 'copied'
                            ? 'Invite link copied to clipboard.'
                            : 'Invite shared.'
                        );
                      }}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-2"
                    >
                      <UserPlus className="w-4 h-4" />
                      Invite {savedContact.displayName} to ANURAG CHAT
                    </button>

                    {infoNotice && (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 text-center">
                        {infoNotice}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {chat.type === 'group' && (
              <>
                <form onSubmit={handleUpdateGroupMetadata} className="space-y-3">
                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">Group Name</label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={editGroupName}
                      onChange={(e) => setEditGroupName(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">Description</label>
                    <textarea
                      rows={2}
                      disabled={!isAdmin}
                      value={editGroupDesc}
                      onChange={(e) => setEditGroupDesc(e.target.value)}
                      className="w-full p-3 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
                    />
                  </div>
                  {isAdmin && (
                    <button
                      type="submit"
                      className="w-full min-h-[40px] rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Save Group Details
                    </button>
                  )}
                </form>

                <div>
                  <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2">
                    Members ({chat.memberIds.length})
                  </h4>
                  <div className="space-y-2">
                    {chat.memberIds.map((uid) => {
                      const u = allUsers.find((usr) => usr.uid === uid);
                      const memberIsAdmin = chat.adminIds.includes(uid);
                      return (
                        <div
                          key={uid}
                          className="p-2.5 rounded-xl border border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">
                              {u?.displayName || uid.slice(0, 8)}
                            </div>
                            <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                              {memberIsAdmin ? 'Group Admin' : 'Member'}
                            </div>
                          </div>
                          {isAdmin && uid !== chat.createdBy && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleToggleAdminRole(uid)}
                                className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-emerald-950/50 text-[11px] font-medium"
                              >
                                {memberIsAdmin ? 'Demote' : 'Make Admin'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(uid)}
                                className="px-2.5 py-1 rounded-lg bg-red-500/10 text-red-500 text-[11px] font-medium"
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {isAdmin && (
                  <div>
                    <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2">
                      Add Contacts to Group
                    </h4>
                    <div className="space-y-1.5">
                      {allUsers
                        .filter((u) => !chat.memberIds.includes(u.uid))
                        .map((u) => (
                          <button
                            key={u.uid}
                            type="button"
                            onClick={() => handleAddMember(u.uid)}
                            className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between text-xs hover:bg-emerald-500/10"
                          >
                            <span>{u.displayName}</span>
                            <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {/* Instagram / Facebook-style Share & Forward Sheet */}
      {forwardMsg && (() => {
        const shareContent = getShareableMessageContent(forwardMsg);
        const filteredChats = allChats.filter((c) => {
          const peer =
            c.type === 'direct'
              ? allUsers.find((u) => u.uid === c.memberIds.find((id) => id !== currentUser.uid))
              : undefined;
          const label = c.type === 'group' ? c.name || 'Group' : peer?.displayName || c.name || 'Chat';
          return !shareSearch.trim() || label.toLowerCase().includes(shareSearch.toLowerCase());
        });

        return (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
            <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0b120f] border border-zinc-200 dark:border-emerald-500/20 p-5 pb-safe shadow-2xl space-y-4">
              <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto sm:hidden" />

              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-base">Share message</h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[260px]">
                    {shareContent.text || forwardMsg.mediaName || 'Shared media'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setForwardMsg(null)}
                  aria-label="Close share sheet"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Share to Other Apps (Instagram, Facebook, WhatsApp, SMS, All Apps) */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
                  Share to Another App
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-medium">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await shareMessageNative({
                        title: 'Shared from ANURAG CHAT',
                        text: shareContent.text,
                        mediaUrl: shareContent.mediaUrl,
                      });
                      setShareFeedback(
                        res === 'copied'
                          ? 'Copied to clipboard to paste in any app.'
                          : 'Opened device share sheet.'
                      );
                    }}
                    className="min-h-[48px] px-2.5 py-2 rounded-2xl border border-zinc-200 dark:border-emerald-500/20 hover:bg-emerald-500/10 flex flex-col items-center justify-center gap-1"
                  >
                    <Share2 className="w-4 h-4 text-emerald-500" />
                    <span>All Apps</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const res = await shareToInstagram({
                        text: shareContent.text,
                        mediaUrl: shareContent.mediaUrl,
                      });
                      setShareFeedback(
                        res === 'copied'
                          ? 'Message copied — paste directly into Instagram!'
                          : 'Shared via Instagram.'
                      );
                    }}
                    className="min-h-[48px] px-2.5 py-2 rounded-2xl border border-zinc-200 dark:border-emerald-500/20 hover:bg-pink-500/10 flex flex-col items-center justify-center gap-1"
                  >
                    <ExternalLink className="w-4 h-4 text-pink-500" />
                    <span>Instagram</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      await shareToFacebook({
                        text: shareContent.text,
                        mediaUrl: shareContent.mediaUrl,
                      });
                      setShareFeedback('Opened Facebook share.');
                    }}
                    className="min-h-[48px] px-2.5 py-2 rounded-2xl border border-zinc-200 dark:border-emerald-500/20 hover:bg-blue-500/10 flex flex-col items-center justify-center gap-1"
                  >
                    <ExternalLink className="w-4 h-4 text-blue-500" />
                    <span>Facebook</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      if (savedContact?.phone && !shareContent.mediaUrl) {
                        openContinueOnWhatsApp(
                          savedContact.phone,
                          shareContent.text || 'Shared from ANURAG CHAT'
                        );
                      } else {
                        await shareToWhatsAppNative({
                          title: 'Shared from ANURAG CHAT',
                          text: shareContent.text,
                          mediaUrl: shareContent.mediaUrl,
                          mediaName: forwardMsg.mediaName,
                        });
                      }
                      setShareFeedback('Opened WhatsApp share.');
                    }}
                    className="min-h-[48px] px-2.5 py-2 rounded-2xl border border-zinc-200 dark:border-emerald-500/20 hover:bg-emerald-500/10 flex flex-col items-center justify-center gap-1"
                  >
                    <MessageCircle className="w-4 h-4 text-emerald-500" />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const body = [shareContent.text, shareContent.mediaUrl]
                        .filter(Boolean)
                        .join('\n');
                      openSmsComposer(savedContact?.phone || '', body);
                      setShareFeedback('Opened SMS composer.');
                    }}
                    className="min-h-[48px] px-2.5 py-2 rounded-2xl border border-zinc-200 dark:border-emerald-500/20 hover:bg-zinc-100 dark:hover:bg-emerald-950/40 flex flex-col items-center justify-center gap-1"
                  >
                    <Phone className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                    <span>SMS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const body = [shareContent.text, shareContent.mediaUrl]
                        .filter(Boolean)
                        .join('\n');
                      navigator.clipboard?.writeText(body).catch(() => {});
                      setShareFeedback('Message copied to clipboard.');
                    }}
                    className="min-h-[48px] px-2.5 py-2 rounded-2xl border border-zinc-200 dark:border-emerald-500/20 hover:bg-zinc-100 dark:hover:bg-emerald-950/40 flex flex-col items-center justify-center gap-1"
                  >
                    <Copy className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                    <span>Copy</span>
                  </button>
                </div>
              </div>

              {shareFeedback && (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
                  {shareFeedback}
                </div>
              )}

              {/* Share inside ANURAG CHAT */}
              <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-emerald-500/15">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Send in ANURAG CHAT
                </div>
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={shareSearch}
                    onChange={(e) => setShareSearch(e.target.value)}
                    placeholder="Search chats or groups..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                  {filteredChats.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-4">
                      No matching chats found.
                    </p>
                  ) : (
                    filteredChats.map((c) => {
                      const peer =
                        c.type === 'direct'
                          ? allUsers.find((u) => u.uid === c.memberIds.find((id) => id !== currentUser.uid))
                          : undefined;
                      const label =
                        c.type === 'group' ? c.name || 'Group' : peer?.displayName || c.name || 'Chat';
                      const alreadySent = Boolean(sharedChatIds[c.id]);

                      return (
                        <div
                          key={c.id}
                          className="w-full min-h-[46px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs font-bold shrink-0">
                              {c.type === 'group' ? <Users className="w-4 h-4" /> : label.slice(0, 2).toUpperCase()}
                            </div>
                            <span className="text-sm font-medium truncate">{label}</span>
                          </div>
                          <button
                            type="button"
                            disabled={alreadySent}
                            onClick={() => handleForwardToChat(c)}
                            className={`min-h-[34px] px-3.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                              alreadySent
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            }`}
                          >
                            {alreadySent ? 'Sent' : 'Send'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Safety Number Modal */}
      {showSafetyModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#0b120f] border border-zinc-200 dark:border-emerald-500/20 p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-emerald-500 mb-3">
              <ShieldCheck className="w-5 h-5" />
              <h3 className="font-display font-bold text-base">End-to-End Safety Number</h3>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Compare this 96-bit SHA-256 key fingerprint with {peerUser?.displayName || 'your contact'}.
              Matching digits confirm your ECDH P-256 channel is verified.
            </p>
            <pre className="mt-4 p-4 rounded-2xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 font-mono text-sm text-center tracking-wider whitespace-pre-wrap">
              {safetyCode}
            </pre>
            <button
              type="button"
              onClick={() => setShowSafetyModal(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
