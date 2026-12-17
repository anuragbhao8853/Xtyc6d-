import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  CircleDot,
  Download,
  Home,
  Lock,
  MessageSquare,
  Moon,
  Phone,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sun,
  User as UserIcon,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  onAuthStateChanged,
  OperationType,
  sendEmailVerification,
  signOut,
} from './lib/firebase';
import { ensureUserKeyPair, hashLookupValue, hashPhoneCandidates } from './lib/crypto';
import {
  openContinueOnWhatsApp,
  requestContactOtpChallenge,
  verifyContactOtpChallenge,
} from './lib/api';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WelcomeAuthScreen } from './components/WelcomeAuthScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { ChatRoom } from './components/ChatRoom';
import { StatusScreen } from './components/StatusScreen';
import { ActiveCallOverlay, CallsScreen } from './components/CallsScreen';
import { ContactsScreen, GroupsScreen } from './components/ContactsGroupsScreens';
import { AddContactModal } from './components/AddContactModal';
import {
  OwnerLockModal,
  OwnerLockOverlay,
  OwnerLockRecord,
  loadOwnerLockRecord,
} from './components/OwnerLockOverlay';
import { WhatsAppBridgeScreen } from './components/WhatsAppBridgeScreen';
import { ProfileScreen, SettingsScreen } from './components/ProfileSettingsScreens';
import {
  CallRecord,
  Chat,
  SavedContact,
  ScreenId,
  StatusUpdate,
  UserPrivate,
  UserPublic,
} from './types';

function makeDirectChatId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].sort();
  return `dm_${sorted[0]}_${sorted[1]}`.slice(0, 128);
}

function sanitizeUsername(seed: string): string {
  const cleaned = seed.toLowerCase().replace(/[^a-z0-9_.\-]/g, '');
  return cleaned.length >= 2 ? cleaned.slice(0, 32) : `user_${Date.now().toString().slice(-4)}`;
}

const AppContent: React.FC = () => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [privateUser, setPrivateUser] = useState<UserPrivate | null>(null);

  const [contacts, setContacts] = useState<UserPublic[]>([]);
  const [savedContacts, setSavedContacts] = useState<SavedContact[]>([]);
  const [extraUsers, setExtraUsers] = useState<Record<string, UserPublic>>({});
  const [chats, setChats] = useState<Chat[]>([]);
  const [statuses, setStatuses] = useState<StatusUpdate[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);

  const [activeScreen, setActiveScreen] = useState<ScreenId>('home');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [showAddContact, setShowAddContact] = useState(false);
  const [ownerLockRecord, setOwnerLockRecord] = useState<OwnerLockRecord | null>(null);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [showOwnerLockSetup, setShowOwnerLockSetup] = useState(false);
  const [otpToast, setOtpToast] = useState<{
    title: string;
    body: string;
    otpCode: string;
    chatId: string;
  } | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('anurag_theme');
    return saved ? saved === 'dark' : true;
  });
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const lastNotifiedChatRef = useRef<Record<string, string>>({});

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('anurag_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Auth Readiness Gate & Profile Bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setCurrentUser(null);
        setPrivateUser(null);
        setContacts([]);
        setSavedContacts([]);
        setExtraUsers({});
        setChats([]);
        setStatuses([]);
        setCalls([]);
        setActiveChatId(null);
        setActiveCall(null);
        setOtpToast(null);
        setActiveScreen('home');
        setOwnerLockRecord(null);
        setIsAppLocked(false);
        setShowOwnerLockSetup(false);
        lastNotifiedChatRef.current = {};
        setAuthReady(true);
        return;
      }

      const existingLock = loadOwnerLockRecord(user.uid);
      setOwnerLockRecord(existingLock);
      setIsAppLocked(Boolean(existingLock));

      const isVerifiedUser =
        user.emailVerified ||
        user.providerData.some((p) => p.providerId === 'phone' || p.providerId === 'google.com');

      if (!isVerifiedUser) {
        setAuthReady(true);
        return;
      }

      try {
        const { publicKeyJwkString } = await ensureUserKeyPair(user.uid);
        const pubRef = doc(db, 'usersPublic', user.uid);
        const privRef = doc(db, 'usersPrivate', user.uid);

        const pubSnap = await getDoc(pubRef);
        if (!pubSnap.exists()) {
          const fallbackName =
            user.displayName || user.email?.split('@')[0] || 'ANURAG Member';
          const usernameSeed = sanitizeUsername(
            user.email?.split('@')[0] || user.displayName || user.uid.slice(0, 8)
          );
          const initialPub: UserPublic = {
            uid: user.uid,
            displayName: fallbackName.slice(0, 80),
            username: usernameSeed,
            about: 'Available on ANURAG CHAT',
            avatarUrl: (user.photoURL || '').slice(0, 512),
            isOnline: true,
            searchable: false,
            lastSeenPrivacy: 'everyone',
            readReceiptsEnabled: true,
            publicKeyJwk: publicKeyJwkString,
          };
          await setDoc(pubRef, {
            ...initialPub,
            lastSeen: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setCurrentUser(initialPub);
        } else {
          await updateDoc(pubRef, {
            isOnline: true,
            publicKeyJwk: publicKeyJwkString,
            lastSeen: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setCurrentUser(pubSnap.data() as UserPublic);
        }

        const privSnap = await getDoc(privRef);
        let loadedPriv: UserPrivate;
        if (!privSnap.exists()) {
          loadedPriv = {
            uid: user.uid,
            email: (user.email || '').slice(0, 160),
            phone: (user.phoneNumber || '').slice(0, 32),
            phoneVerified: Boolean(user.phoneNumber),
            blockedUids: [],
            whatsappNumber: '',
            fcmEnabled: true,
          };
          await setDoc(privRef, {
            ...loadedPriv,
            updatedAt: serverTimestamp(),
          });
          setPrivateUser(loadedPriv);
        } else {
          loadedPriv = privSnap.data() as UserPrivate;
          setPrivateUser(loadedPriv);
        }

        // Index hashed email & verified phone in lookupIndex so contacts can auto-link
        if (user.email) {
          const emailHash = await hashLookupValue('email', user.email);
          if (emailHash) {
            await setDoc(doc(db, 'lookupIndex', emailHash), {
              hashId: emailHash,
              uid: user.uid,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
        if (loadedPriv.phone && loadedPriv.phoneVerified) {
          const phoneHashes = await hashPhoneCandidates(loadedPriv.phone);
          await Promise.all(
            phoneHashes.map((phoneHash) =>
              setDoc(doc(db, 'lookupIndex', phoneHash), {
                hashId: phoneHash,
                uid: user.uid,
                updatedAt: serverTimestamp(),
              }).catch(() => {})
            )
          );
        }

        if (localStorage.getItem('anurag_pending_phone')) {
          setActiveScreen('profile');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `usersPublic/${user.uid}`);
      } finally {
        setAuthReady(true);
      }
    });

    return unsub;
  }, []);

  // Presence heartbeat & background auto-lock
  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid) return;
    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      if (!visible && ownerLockRecord?.lockOnBackground) {
        setIsAppLocked(true);
      }
      updateDoc(doc(db, 'usersPublic', uid), {
        isOnline: visible,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [firebaseUser?.uid, ownerLockRecord?.lockOnBackground]);

  // Real-time Firestore Subscriptions
  const uid = firebaseUser?.uid;
  const isVerified = Boolean(
    firebaseUser &&
      (firebaseUser.emailVerified ||
        firebaseUser.providerData.some(
          (p) => p.providerId === 'phone' || p.providerId === 'google.com'
        ))
  );

  useEffect(() => {
    if (!authReady || !uid || !isVerified) return;

    const unsubSelfPub = onSnapshot(
      doc(db, 'usersPublic', uid),
      (snap) => {
        if (snap.exists()) setCurrentUser(snap.data() as UserPublic);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `usersPublic/${uid}`)
    );

    const unsubSelfPriv = onSnapshot(
      doc(db, 'usersPrivate', uid),
      (snap) => {
        if (snap.exists()) setPrivateUser(snap.data() as UserPrivate);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `usersPrivate/${uid}`)
    );

    const unsubSavedContacts = onSnapshot(
      query(collection(db, 'savedContacts'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as SavedContact);
        list.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setSavedContacts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'savedContacts')
    );

    const unsubChats = onSnapshot(
      query(
        collection(db, 'chats'),
        where('memberIds', 'array-contains', uid),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Chat);
        list.sort((a, b) => {
          const ta = (a.lastMessageAt as { seconds?: number })?.seconds || 0;
          const tb = (b.lastMessageAt as { seconds?: number })?.seconds || 0;
          return tb - ta;
        });
        setChats(list);

        // Real-time Notification trigger for new incoming messages (safe across desktop + Android WebView)
        if (notificationsEnabled && typeof Notification !== 'undefined') {
          const hidePreview = Boolean(isAppLocked || ownerLockRecord?.hidePreviews);
          list.forEach((c) => {
            const stamp = String((c.lastMessageAt as { seconds?: number })?.seconds || '');
            const prev = lastNotifiedChatRef.current[c.id];
            if (
              prev &&
              stamp &&
              prev !== stamp &&
              c.lastMessageSenderId &&
              c.lastMessageSenderId !== uid &&
              (c.id !== activeChatId || document.visibilityState !== 'visible')
            ) {
              const title = hidePreview
                ? 'ANURAG CHAT'
                : `ANURAG CHAT · ${c.name || 'New Message'}`;
              const options = {
                body: hidePreview
                  ? 'New encrypted message · Unlock as app owner to read'
                  : c.lastMessageText || 'Sent a new message',
                icon: '/assets/aistudio/1797160562386_34278ad8.png',
              };
              try {
                new Notification(title, options);
              } catch {
                navigator.serviceWorker
                  ?.getRegistration()
                  .then((reg) => reg?.showNotification(title, options))
                  .catch(() => {});
              }
            }
            if (stamp) lastNotifiedChatRef.current[c.id] = stamp;
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'chats')
    );

    const unsubStatuses = onSnapshot(
      query(collection(db, 'statuses'), where('visibleTo', 'array-contains', uid), limit(40)),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as StatusUpdate);
        list.sort((a, b) => {
          const ta = (a.createdAt as { seconds?: number })?.seconds || 0;
          const tb = (b.createdAt as { seconds?: number })?.seconds || 0;
          return tb - ta;
        });
        setStatuses(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'statuses')
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'calls'),
        where('participantIds', 'array-contains', uid),
        limit(30)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as CallRecord);
        list.sort((a, b) => {
          const ta = (a.createdAt as { seconds?: number })?.seconds || 0;
          const tb = (b.createdAt as { seconds?: number })?.seconds || 0;
          return tb - ta;
        });
        setCalls(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls')
    );

    return () => {
      unsubSelfPub();
      unsubSelfPriv();
      unsubSavedContacts();
      unsubChats();
      unsubStatuses();
      unsubCalls();
    };
  }, [authReady, uid, isVerified, notificationsEnabled, activeChatId, isAppLocked, ownerLockRecord?.hidePreviews]);

  // Fetch public profiles strictly for linked saved contacts & active chat members (no global directory)
  useEffect(() => {
    const peerUidsFromChats = chats.flatMap((c) => c.memberIds).filter((id) => id && id !== uid);
    const peerUidsFromSaved = savedContacts.map((sc) => sc.linkedUid || '').filter(Boolean);
    const missingUids = Array.from(new Set([...peerUidsFromSaved, ...peerUidsFromChats])).filter(
      (linked) =>
        Boolean(linked) &&
        linked !== uid &&
        !contacts.some((u) => u.uid === linked) &&
        !extraUsers[linked]
    );
    if (missingUids.length === 0) return;

    let cancelled = false;
    Promise.all(
      missingUids.slice(0, 30).map(async (targetUid) => {
        try {
          const snap = await getDoc(doc(db, 'usersPublic', targetUid));
          if (snap.exists()) return snap.data() as UserPublic;
        } catch {
          // Ignore unavailable user profiles
        }
        return null;
      })
    ).then((fetched) => {
      if (cancelled) return;
      const updates: Record<string, UserPublic> = {};
      fetched.forEach((u) => {
        if (u) updates[u.uid] = u;
      });
      if (Object.keys(updates).length > 0) {
        setExtraUsers((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [savedContacts, chats, contacts, extraUsers, uid]);

  const resolveSavedContactLink = async (sc: SavedContact): Promise<SavedContact> => {
    if (!currentUser || sc.linkedUid || !sc.phone) return sc;
    try {
      const candidates = await hashPhoneCandidates(sc.phone);
      for (const phoneHash of candidates) {
        const lookupSnap = await getDoc(doc(db, 'lookupIndex', phoneHash));
        if (lookupSnap.exists()) {
          const candidateUid = String(lookupSnap.data().uid || '').slice(0, 128);
          if (candidateUid && candidateUid !== currentUser.uid) {
            await updateDoc(doc(db, 'savedContacts', sc.id), {
              linkedUid: candidateUid,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
            const pubSnap = await getDoc(doc(db, 'usersPublic', candidateUid)).catch(() => null);
            if (pubSnap && pubSnap.exists()) {
              const peerData = pubSnap.data() as UserPublic;
              setExtraUsers((prev) => ({ ...prev, [peerData.uid]: peerData }));
            }
            return { ...sc, linkedUid: candidateUid };
          }
        }
      }
    } catch {
      // Non-critical lookup failure
    }
    return sc;
  };

  // Continuously detect when unlinked saved phone contacts install & verify ANURAG CHAT
  useEffect(() => {
    if (!currentUser) return;
    const unlinked = savedContacts.filter((sc) => !sc.linkedUid && Boolean(sc.phone));
    if (unlinked.length === 0) return;

    let cancelled = false;
    const checkAll = async () => {
      for (const sc of unlinked.slice(0, 12)) {
        if (cancelled) break;
        await resolveSavedContactLink(sc);
      }
    };

    checkAll();
    const timer = window.setInterval(checkAll, 10000);
    const onFocus = () => {
      void checkAll();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [savedContacts, currentUser?.uid]);

  const allKnownUsers = useMemo(() => {
    const map = new Map<string, UserPublic>();
    Object.values(extraUsers).forEach((u) => map.set(u.uid, u));
    contacts.forEach((c) => map.set(c.uid, c));
    if (currentUser) map.set(currentUser.uid, currentUser);
    return Array.from(map.values());
  }, [contacts, extraUsers, currentUser]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const activeSavedContact = useMemo(() => {
    if (!activeChat || activeChat.type !== 'direct' || !currentUser) return undefined;
    const peerId = activeChat.memberIds.find((id) => id !== currentUser.uid);
    if (peerId) {
      return savedContacts.find((sc) => sc.linkedUid === peerId);
    }
    return savedContacts.find(
      (sc) => sc.id === activeChat.description || activeChat.id === `sc_${sc.id}`.slice(0, 128)
    );
  }, [activeChat, savedContacts, currentUser]);

  const filteredChats = useMemo(() => {
    if (!chatSearch.trim()) return chats;
    const q = chatSearch.toLowerCase();
    return chats.filter((c) => {
      const peer =
        c.type === 'direct'
          ? allKnownUsers.find((u) => u.uid === c.memberIds.find((id) => id !== uid))
          : undefined;
      const title = c.type === 'group' ? c.name || '' : peer?.displayName || c.name || '';
      return (
        title.toLowerCase().includes(q) ||
        (c.lastMessageText || '').toLowerCase().includes(q)
      );
    });
  }, [chats, chatSearch, allKnownUsers, uid]);

  // Actions
  const handleStartDirectChat = async (peer: UserPublic) => {
    if (!currentUser) return;
    const chatId = makeDirectChatId(currentUser.uid, peer.uid);
    const existing = chats.find((c) => c.id === chatId);
    if (existing) {
      setActiveChatId(existing.id);
      setActiveScreen('chats');
      return;
    }

    const chatRef = doc(db, 'chats', chatId);
    try {
      const snap = await getDoc(chatRef);
      if (!snap.exists()) {
        await setDoc(chatRef, {
          id: chatId,
          type: 'direct',
          name: '',
          description: '',
          avatarUrl: '',
          createdBy: currentUser.uid,
          memberIds: [currentUser.uid, peer.uid],
          adminIds: [currentUser.uid, peer.uid],
          e2eeEnabled: true,
          lastMessageText: '',
          lastMessageType: 'text',
          lastMessageSenderId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setActiveChatId(chatId);
      setActiveScreen('chats');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}`);
    }
  };

  const handleChatSavedContact = async (inputSc: SavedContact) => {
    if (!currentUser) return;
    const sc = inputSc.linkedUid ? inputSc : await resolveSavedContactLink(inputSc);

    if (sc.linkedUid && sc.linkedUid !== currentUser.uid) {
      let peer = allKnownUsers.find((u) => u.uid === sc.linkedUid);
      if (!peer) {
        try {
          const snap = await getDoc(doc(db, 'usersPublic', sc.linkedUid));
          if (snap.exists()) {
            peer = snap.data() as UserPublic;
            setExtraUsers((prev) => ({ ...prev, [peer!.uid]: peer! }));
          }
        } catch {
          // Fall back to local contact chat if public profile is unavailable
        }
      }
      if (peer) {
        await handleStartDirectChat(peer);
        // Migrate any earlier un-migrated messages from sc_ thread into live 2-way dm_ chat
        const legacyChatId = `sc_${sc.id}`.slice(0, 128);
        const targetChatId = makeDirectChatId(currentUser.uid, peer.uid);
        try {
          const legacyChatSnap = await getDoc(doc(db, 'chats', legacyChatId));
          const legacySnap = legacyChatSnap.exists()
            ? await getDocs(
                query(collection(db, 'chats', legacyChatId, 'messages'), orderBy('createdAt', 'asc'), limit(40))
              )
            : null;
          if (legacySnap && !legacySnap.empty) {
            let lastPreview = '';
            let migratedCount = 0;
            for (const d of legacySnap.docs) {
              const m = d.data();
              if (m.deleted) continue;
              const migId = `mig_${d.id}`.slice(0, 128);
              const migratedRef = doc(db, 'chats', targetChatId, 'messages', migId);
              const existingMig = await getDoc(migratedRef);
              if (existingMig.exists()) continue;
              await setDoc(migratedRef, {
                id: migId,
                chatId: targetChatId,
                senderId: currentUser.uid,
                senderName: currentUser.displayName,
                type: m.type === 'e2ee' ? 'text' : m.type || 'text',
                text: String(m.text || '').slice(0, 4000),
                encryptedPayload: '',
                mediaUrl: String(m.mediaUrl || ''),
                mediaName: String(m.mediaName || ''),
                mediaSize: Number(m.mediaSize || 0),
                voiceDurationSec: Number(m.voiceDurationSec || 0),
                replyToId: '',
                replyToText: '',
                replyToSender: '',
                forwardedFrom: '',
                isPinned: false,
                starredBy: [],
                readBy: [currentUser.uid],
                deliveredTo: [currentUser.uid],
                edited: false,
                deleted: false,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              lastPreview = String(m.text || m.mediaName || m.type || '').slice(0, 120);
              migratedCount += 1;
            }
            if (migratedCount > 0 && lastPreview) {
              await updateDoc(doc(db, 'chats', targetChatId), {
                lastMessageText: lastPreview,
                lastMessageType: 'text',
                lastMessageSenderId: currentUser.uid,
                lastMessageAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch {
          // Non-critical migration fallback
        }
        return;
      }
    }

    const chatId = `sc_${sc.id}`.slice(0, 128);
    const existing = chats.find((c) => c.id === chatId);
    if (existing) {
      setActiveChatId(existing.id);
      setActiveScreen('chats');
      return;
    }

    const chatRef = doc(db, 'chats', chatId);
    try {
      const snap = await getDoc(chatRef);
      if (!snap.exists()) {
        await setDoc(chatRef, {
          id: chatId,
          type: 'direct',
          name: sc.displayName.slice(0, 100),
          description: sc.id.slice(0, 240),
          avatarUrl: '',
          createdBy: currentUser.uid,
          memberIds: [currentUser.uid],
          adminIds: [currentUser.uid],
          e2eeEnabled: false,
          lastMessageText: '',
          lastMessageType: 'text',
          lastMessageSenderId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setActiveChatId(chatId);
      setActiveScreen('chats');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}`);
    }
  };

  useEffect(() => {
    if (!currentUser || !activeChatId || !activeChatId.startsWith('sc_')) return;
    const matched = savedContacts.find((sc) => `sc_${sc.id}`.slice(0, 128) === activeChatId);
    if (matched?.linkedUid && matched.linkedUid !== currentUser.uid) {
      void handleChatSavedContact(matched);
    }
  }, [activeChatId, savedContacts, currentUser?.uid]);

  const deliverAnuragChatOtpMessage = async (params: {
    title: string;
    body: string;
    otpCode: string;
  }) => {
    if (!currentUser) return;
    const otpChatId = `otp_${currentUser.uid}`.slice(0, 128);
    const otpChatRef = doc(db, 'chats', otpChatId);
    try {
      const chatSnap = await getDoc(otpChatRef);
      if (!chatSnap.exists()) {
        await setDoc(otpChatRef, {
          id: otpChatId,
          type: 'direct',
          name: 'ANURAG CHAT Security',
          description: 'Official OTP & security verification alerts',
          avatarUrl: '',
          createdBy: currentUser.uid,
          memberIds: [currentUser.uid],
          adminIds: [currentUser.uid],
          e2eeEnabled: false,
          lastMessageText: params.body.slice(0, 120),
          lastMessageType: 'text',
          lastMessageSenderId: currentUser.uid,
          lastMessageAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const msgRef = doc(collection(db, 'chats', otpChatId, 'messages'));
      await setDoc(msgRef, {
        id: msgRef.id,
        chatId: otpChatId,
        senderId: currentUser.uid,
        senderName: 'ANURAG CHAT Security',
        type: 'text',
        text: params.body.slice(0, 4000),
        encryptedPayload: '',
        mediaUrl: '',
        mediaName: '',
        mediaSize: 0,
        voiceDurationSec: 0,
        replyToId: '',
        replyToText: '',
        replyToSender: '',
        forwardedFrom: '',
        isPinned: false,
        starredBy: [],
        readBy: [currentUser.uid],
        deliveredTo: [currentUser.uid],
        edited: false,
        deleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(otpChatRef, {
        lastMessageText: params.body.slice(0, 120),
        lastMessageType: 'text',
        lastMessageSenderId: currentUser.uid,
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Even if Firestore write is skipped, keep the live in-app OTP banner visible
    }

    setOtpToast({
      title: params.title,
      body: params.body,
      otpCode: params.otpCode,
      chatId: otpChatId,
    });

    if (notificationsEnabled && typeof Notification !== 'undefined') {
      try {
        new Notification(`ANURAG CHAT · ${params.title}`, {
          body: params.body,
          icon: '/assets/aistudio/1797160562386_34278ad8.png',
        });
      } catch {
        navigator.serviceWorker
          ?.getRegistration()
          .then((reg) =>
            reg?.showNotification(`ANURAG CHAT · ${params.title}`, {
              body: params.body,
              icon: '/assets/aistudio/1797160562386_34278ad8.png',
            })
          )
          .catch(() => {});
      }
    }
  };

  const handleSendContactOtp = async (displayName: string, phone: string) => {
    const res = await requestContactOtpChallenge(displayName, phone);
    await deliverAnuragChatOtpMessage({
      title: 'New Contact OTP',
      body: `Your ANURAG CHAT OTP to add contact "${res.displayName}" (${res.target}) is ${res.inAppOtpCode}. Valid for 5 minutes.`,
      otpCode: res.inAppOtpCode,
    });
    return { target: res.target };
  };

  const handleSaveContact = async (input: {
    displayName: string;
    phone: string;
    notes: string;
    openChatImmediately: boolean;
  }): Promise<{ linkedToRegisteredUser: boolean }> => {
    if (!currentUser) {
      throw new Error('Sign in required before saving contacts.');
    }

    let linkedUid = '';
    const trimmedPhone = input.phone.trim();

    // Resolve phone number match via SHA-256 lookupIndex (supports full digits & 10-digit local format)
    if (trimmedPhone) {
      const candidates = await hashPhoneCandidates(trimmedPhone);
      for (const phoneHash of candidates) {
        try {
          const lookupSnap = await getDoc(doc(db, 'lookupIndex', phoneHash));
          if (lookupSnap.exists()) {
            const candidateUid = String(lookupSnap.data().uid || '');
            if (candidateUid && candidateUid !== currentUser.uid) {
              linkedUid = candidateUid;
              break;
            }
          }
        } catch {
          // Lookup failed cleanly; proceed with next candidate
        }
      }
    }

    const contactRef = doc(collection(db, 'savedContacts'));
    const newContact: SavedContact = {
      id: contactRef.id,
      ownerId: currentUser.uid,
      displayName: input.displayName.trim().slice(0, 80),
      phone: trimmedPhone.slice(0, 32),
      email: '',
      linkedUid: linkedUid.slice(0, 128),
      notes: input.notes.trim().slice(0, 200),
    };

    try {
      await setDoc(contactRef, {
        ...newContact,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `savedContacts/${contactRef.id}`);
    }

    if (input.openChatImmediately) {
      await handleChatSavedContact(newContact);
    }

    return { linkedToRegisteredUser: Boolean(linkedUid) };
  };

  const handleDeleteSavedContact = async (contactId: string) => {
    try {
      await deleteDoc(doc(db, 'savedContacts', contactId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `savedContacts/${contactId}`);
    }
  };

  const handleCreateGroup = async (
    name: string,
    description: string,
    memberIds: string[]
  ) => {
    if (!currentUser) return;
    const chatRef = doc(collection(db, 'chats'));
    const allMembers = Array.from(new Set([currentUser.uid, ...memberIds])).slice(0, 50);
    try {
      await setDoc(chatRef, {
        id: chatRef.id,
        type: 'group',
        name: name.slice(0, 100),
        description: description.slice(0, 240),
        avatarUrl: '',
        createdBy: currentUser.uid,
        memberIds: allMembers,
        adminIds: [currentUser.uid],
        e2eeEnabled: false,
        lastMessageText: `${currentUser.displayName} created group "${name}"`,
        lastMessageType: 'text',
        lastMessageSenderId: currentUser.uid,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveChatId(chatRef.id);
      setActiveScreen('chats');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chats/${chatRef.id}`);
    }
  };

  const handleStartCall = async (peer: UserPublic, type: 'voice' | 'video') => {
    if (!currentUser) return;
    const callRef = doc(collection(db, 'calls'));
    const newCall: CallRecord = {
      id: callRef.id,
      callerId: currentUser.uid,
      callerName: currentUser.displayName,
      calleeId: peer.uid,
      calleeName: peer.displayName,
      participantIds: [currentUser.uid, peer.uid],
      type,
      status: 'active',
      durationSec: 0,
    };
    try {
      await setDoc(callRef, {
        ...newCall,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveCall(newCall);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `calls/${callRef.id}`);
    }
  };

  const handleEndCall = async (durationSec: number) => {
    if (!activeCall) return;
    const callId = activeCall.id;
    setActiveCall(null);
    try {
      await updateDoc(doc(db, 'calls', callId), {
        status: 'ended',
        durationSec,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Call already ended
    }
  };

  const handleToggleBlock = async (targetUid: string) => {
    if (!currentUser || !privateUser) return;
    const isBlocked = privateUser.blockedUids.includes(targetUid);
    try {
      await updateDoc(doc(db, 'usersPrivate', currentUser.uid), {
        blockedUids: isBlocked ? arrayRemove(targetUid) : arrayUnion(targetUid),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `usersPrivate/${currentUser.uid}`);
    }
  };

  const handleReportUser = async (reportedUid: string, reason: string) => {
    if (!currentUser) return;
    const reportRef = doc(collection(db, 'reports'));
    try {
      await setDoc(reportRef, {
        id: reportRef.id,
        reporterId: currentUser.uid,
        reportedUid,
        reason: reason.slice(0, 500),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `reports/${reportRef.id}`);
    }
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotificationsEnabled(perm === 'granted');
    } catch {
      setNotificationsEnabled(false);
    }
  };

  const handleSignOut = async () => {
    if (currentUser) {
      await updateDoc(doc(db, 'usersPublic', currentUser.uid), {
        isOnline: false,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    await signOut(auth);
  };

  if (!authReady) {
    return <LoadingScreen stage="auth" />;
  }

  if (!firebaseUser) {
    return (
      <WelcomeAuthScreen
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
      />
    );
  }

  if (!isVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#050807] p-6">
        <div className="max-w-md w-full rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-8 space-y-4">
          <h2 className="text-xl font-bold">Verify Your Email Address</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            We sent a verification link to <strong>{firebaseUser.email}</strong>. Click the link
            in your email, then refresh this page to unlock messaging.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold"
            >
              I Verified My Email — Continue
            </button>
            <button
              type="button"
              onClick={() => sendEmailVerification(firebaseUser)}
              className="min-h-[44px] rounded-xl border border-zinc-200 dark:border-emerald-500/20 text-sm font-medium"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] text-xs text-zinc-500 hover:underline"
            >
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <LoadingScreen stage="keys" />;
  }

  const navItems: Array<{ id: ScreenId; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: 'chats', label: 'Chats', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'contacts', label: 'Contacts', icon: <UserIcon className="w-5 h-5" /> },
    { id: 'groups', label: 'Groups', icon: <Users className="w-5 h-5" /> },
    { id: 'calls', label: 'Calls', icon: <Phone className="w-5 h-5" /> },
    { id: 'status', label: 'Status', icon: <CircleDot className="w-5 h-5" /> },
    { id: 'whatsapp', label: 'WhatsApp', icon: <Share2 className="w-5 h-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
  ];

  const mobileTabs: Array<{ id: ScreenId; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: 'chats', label: 'Chats', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'contacts', label: 'Contacts', icon: <UserIcon className="w-5 h-5" /> },
    { id: 'status', label: 'Status', icon: <CircleDot className="w-5 h-5" /> },
    { id: 'calls', label: 'Calls', icon: <Phone className="w-5 h-5" /> },
  ];

  const isInsideMobileChat = activeScreen === 'chats' && Boolean(activeChat);

  return (
    <div className="h-screen w-full overflow-hidden bg-zinc-50 dark:bg-[#050807] text-zinc-900 dark:text-zinc-100 flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex flex-col justify-between w-20 xl:w-64 border-r border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#080d0b] p-3 xl:p-4 shrink-0">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="w-9 h-9 rounded-xl overflow-hidden border border-emerald-500/30 bg-[#091832] shrink-0">
              <img
                src="/assets/aistudio/1797160562386_34278ad8.png"
                alt="ANURAG CHAT"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.60]"
              />
            </div>
            <div className="hidden xl:block min-w-0">
              <div className="font-display font-bold text-base tracking-tight truncate">
                ANURAG CHAT
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                Connect. Chat. Share.
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-emerald-950/40 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="hidden xl:inline truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-emerald-500/15">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25 flex items-center gap-3 text-xs font-semibold hover:bg-emerald-500/25"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline truncate">Install App</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (ownerLockRecord ? setIsAppLocked(true) : setShowOwnerLockSetup(true))}
            className="w-full min-h-[42px] px-3 rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-emerald-950/40 flex items-center gap-3 text-xs font-medium"
          >
            <Lock className="w-4 h-4 shrink-0 text-emerald-500" />
            <span className="hidden xl:inline">
              {ownerLockRecord ? 'Lock Messages' : 'Set Owner Lock'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className="w-full min-h-[42px] px-3 rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-emerald-950/40 flex items-center gap-3 text-xs font-medium"
          >
            {darkMode ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
            <span className="hidden xl:inline">{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('profile')}
            className={`w-full min-h-[46px] px-2.5 rounded-xl flex items-center gap-3 transition-colors ${
              activeScreen === 'profile'
                ? 'bg-emerald-500/15 border border-emerald-500/30'
                : 'hover:bg-zinc-100 dark:hover:bg-emerald-950/40'
            }`}
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-xs font-bold shrink-0 overflow-hidden">
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                currentUser.displayName.slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="hidden xl:block text-left min-w-0">
              <div className="text-xs font-semibold truncate">{currentUser.displayName}</div>
              <div className="text-[11px] text-zinc-500 truncate">@{currentUser.username}</div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar (hidden when inside active chat room so header stays clean) */}
      {!isInsideMobileChat && (
        <header className="lg:hidden h-14 px-4 border-b border-zinc-200 dark:border-emerald-500/15 bg-white/90 dark:bg-[#080d0b]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden border border-emerald-500/30 bg-[#091832] shrink-0">
              <img
                src="/assets/aistudio/1797160562386_34278ad8.png"
                alt="ANURAG CHAT"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.60]"
              />
            </div>
            <span className="font-display font-bold text-base tracking-tight truncate">
              ANURAG CHAT
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                aria-label="Install app"
                className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                Install
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                ownerLockRecord ? setIsAppLocked(true) : setShowOwnerLockSetup(true)
              }
              aria-label={ownerLockRecord ? 'Lock messages' : 'Set Owner Lock'}
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400"
            >
              <Lock className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('whatsapp')}
              aria-label="WhatsApp Bridge"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('groups')}
              aria-label="Groups"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
            >
              <Users className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('settings')}
              aria-label="Settings"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('profile')}
              aria-label="User Profile"
              className="w-8 h-8 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center overflow-hidden"
            >
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                currentUser.displayName.slice(0, 2).toUpperCase()
              )}
            </button>
          </div>
        </header>
      )}

      {/* Main Content Workspace */}
      <main className="flex-1 min-h-0 overflow-hidden relative">
        <AnimatePresence mode="wait">
          {activeScreen === 'home' && (
            <motion.div
              key="home"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="h-full overflow-y-auto p-5 lg:p-8 max-w-6xl mx-auto space-y-8"
            >
              {/* Home Hero Summary */}
              <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div>
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Connect. Chat. Share.
                  </p>
                  <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight">
                    Welcome, {currentUser.displayName}
                  </h1>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-xl">
                    Your real-time messaging hub is synced with Firebase Firestore and ECDH P-256
                    end-to-end encryption.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAddContact(true)}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center gap-2"
                  >
                    <UserPlus className="w-4 h-4" />
                    Add Contact
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveScreen('chats')}
                    className="min-h-[44px] px-5 rounded-xl border border-zinc-200 dark:border-emerald-500/25 text-sm font-semibold flex items-center gap-2 hover:bg-zinc-50 dark:hover:bg-emerald-950/40"
                  >
                    <MessageSquare className="w-4 h-4 text-emerald-500" />
                    Open Chats
                  </button>
                  <button
                    type="button"
                    onClick={() => openContinueOnWhatsApp(undefined, 'Hello from ANURAG CHAT!')}
                    className="min-h-[44px] px-5 rounded-xl border border-zinc-200 dark:border-emerald-500/25 text-sm font-semibold flex items-center gap-2 hover:bg-zinc-50 dark:hover:bg-emerald-950/40"
                  >
                    <Share2 className="w-4 h-4 text-emerald-500" />
                    Continue on WhatsApp
                  </button>
                </div>
              </div>

              {/* Link Phone Number Prompt for Receiving Phone Messages */}
              {privateUser && !privateUser.phoneVerified && (
                <div className="rounded-3xl border border-emerald-500/30 bg-emerald-500/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <Phone className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display font-bold text-sm text-zinc-900 dark:text-white">
                        Link your phone number to receive messages from contacts
                      </h2>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
                        Verify your mobile number once so anyone who adds your phone number can
                        send real-time messages directly to your phone.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveScreen('profile')}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Link Phone Number
                  </button>
                </div>
              )}

              {/* Owner Message Lock Setup Prompt */}
              {!ownerLockRecord && (
                <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/25 bg-white dark:bg-[#0b120f] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display font-bold text-sm text-zinc-900 dark:text-white">
                        Owner Message Lock — Keep Messages Private to You Only
                      </h2>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
                        Set a 4–6 digit Owner PIN on this phone so only you can open chats, view
                        messages, or read previews.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowOwnerLockSetup(true)}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Set Owner PIN
                  </button>
                </div>
              )}

              {/* 4-Column Quick Metrics Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => setActiveScreen('chats')}
                  className="p-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] text-left hover:border-emerald-500/50 transition-colors"
                >
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Active Chats</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums">{chats.length}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveScreen('contacts')}
                  className="p-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] text-left hover:border-emerald-500/50 transition-colors"
                >
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Contacts</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums">
                    {savedContacts.length}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveScreen('groups')}
                  className="p-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] text-left hover:border-emerald-500/50 transition-colors"
                >
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Groups</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums">
                    {chats.filter((c) => c.type === 'group').length}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveScreen('status')}
                  className="p-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] text-left hover:border-emerald-500/50 transition-colors"
                >
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Status Stories</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums">{statuses.length}</div>
                </button>
              </div>

              {/* Recent Conversations + Quick Contacts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-base">Recent Conversations</h2>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('chats')}
                      className="text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                    >
                      View all
                    </button>
                  </div>
                  {chats.length === 0 ? (
                    <div className="py-8 text-center space-y-3">
                      <p className="text-sm text-zinc-500">
                        Fresh start — zero conversations yet. Add a contact by phone number to begin.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddContact(true)}
                          className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Add Contact
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveScreen('contacts')}
                          className="min-h-[40px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 text-xs font-semibold"
                        >
                          My Contacts
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-200 dark:divide-emerald-500/10">
                      {chats.slice(0, 5).map((c) => {
                        const peer =
                          c.type === 'direct'
                            ? allKnownUsers.find(
                                (u) => u.uid === c.memberIds.find((id) => id !== currentUser.uid)
                              )
                            : undefined;
                        const label =
                          c.type === 'group' ? c.name || 'Group' : peer?.displayName || c.name || 'Chat';
                        const previewText = ownerLockRecord?.hidePreviews
                          ? 'Protected message · Tap to open'
                          : c.lastMessageText || 'No messages yet';
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setActiveChatId(c.id);
                              setActiveScreen('chats');
                            }}
                            className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:opacity-80"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-sm flex items-center gap-1.5">
                                <span className="truncate">{label}</span>
                                {c.e2eeEnabled && <Lock className="w-3 h-3 text-emerald-500" />}
                              </div>
                              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                {previewText}
                              </div>
                            </div>
                            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
                              Open
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-base">Quick Actions</h2>
                  </div>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setShowAddContact(true)}
                      className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-emerald-950/30"
                    >
                      <span>Add Contact & Message</span>
                      <UserPlus className="w-4 h-4 text-emerald-500" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('contacts')}
                      className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-emerald-950/30"
                    >
                      <span>My Contacts ({savedContacts.length})</span>
                      <Plus className="w-4 h-4 text-emerald-500" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('groups')}
                      className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-emerald-950/30"
                    >
                      <span>Create Group Channel</span>
                      <Users className="w-4 h-4 text-emerald-500" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('whatsapp')}
                      className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-emerald-950/30"
                    >
                      <span>WhatsApp Business Bridge</span>
                      <Share2 className="w-4 h-4 text-emerald-500" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('settings')}
                      className="w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-emerald-950/30"
                    >
                      <span>Encrypted Cloud Backup</span>
                      <Lock className="w-4 h-4 text-emerald-500" />
                    </button>
                  </div>
                </section>
              </div>
            </motion.div>
          )}

          {activeScreen === 'chats' && (
            <motion.div
              key="chats"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="h-full flex"
            >
              {/* Conversation List Sidebar */}
              <div
                className={`${
                  activeChat ? 'hidden lg:flex' : 'flex'
                } w-full lg:w-80 xl:w-96 border-r border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#080d0b] flex-col shrink-0`}
              >
                <div className="p-4 border-b border-zinc-200 dark:border-emerald-500/15 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h1 className="font-display font-bold text-lg">Chats</h1>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowAddContact(true)}
                        className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Add Contact
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          ownerLockRecord ? setIsAppLocked(true) : setShowOwnerLockSetup(true)
                        }
                        aria-label={ownerLockRecord ? 'Lock messages' : 'Set Owner Lock'}
                        className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-emerald-500/25 text-xs font-semibold flex items-center gap-1 hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
                      >
                        <Lock className="w-3.5 h-3.5 text-emerald-500" />
                        {ownerLockRecord ? 'Lock' : 'Owner PIN'}
                      </button>
                    </div>
                  </div>
                  <div className="relative">
                    <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={chatSearch}
                      onChange={(e) => setChatSearch(e.target.value)}
                      placeholder="Search conversations..."
                      className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-zinc-200/70 dark:divide-emerald-500/10">
                  {filteredChats.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-500">
                      No conversations yet. Tap Add Contact above to start messaging.
                    </div>
                  ) : (
                    filteredChats.map((c) => {
                      const peer =
                        c.type === 'direct'
                          ? allKnownUsers.find(
                              (u) => u.uid === c.memberIds.find((id) => id !== currentUser.uid)
                            )
                          : undefined;
                      const label =
                        c.type === 'group' ? c.name || 'Group' : peer?.displayName || c.name || 'Chat';
                      const selected = c.id === activeChatId;

                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setActiveChatId(c.id)}
                          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors ${
                            selected
                              ? 'bg-emerald-500/15'
                              : 'hover:bg-zinc-50 dark:hover:bg-emerald-950/30'
                          }`}
                        >
                          <div className="relative shrink-0">
                            {peer?.avatarUrl ? (
                              <img
                                src={peer.avatarUrl}
                                alt={label}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-2xl object-cover border border-emerald-500/25"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center font-bold text-sm">
                                {c.type === 'group' ? (
                                  <Users className="w-5 h-5" />
                                ) : (
                                  label.slice(0, 2).toUpperCase()
                                )}
                              </div>
                            )}
                            {peer?.isOnline && peer.lastSeenPrivacy !== 'nobody' && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#080d0b]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm truncate">{label}</span>
                              {c.e2eeEnabled && (
                                <Lock className="w-3 h-3 text-emerald-500 shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                              {ownerLockRecord?.hidePreviews
                                ? 'Protected message · Tap to open'
                                : c.lastMessageText || 'Tap to send a message'}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Active Chat Room Canvas */}
              <div className={`${activeChat ? 'flex' : 'hidden lg:flex'} flex-1 flex-col min-w-0`}>
                {activeChat ? (
                  <ChatRoom
                    chat={activeChat}
                    currentUser={currentUser}
                    allUsers={allKnownUsers}
                    savedContact={activeSavedContact}
                    allChats={chats}
                    blockedUids={privateUser?.blockedUids || []}
                    onBackMobile={() => setActiveChatId(null)}
                    onStartCall={handleStartCall}
                    onOpenLinkedChat={handleChatSavedContact}
                    onCheckContactJoined={resolveSavedContactLink}
                    onToggleBlockUser={handleToggleBlock}
                    onReportUser={handleReportUser}
                  />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4 bg-zinc-50 dark:bg-[#050807]">
                    <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center">
                      <MessageSquare className="w-8 h-8" />
                    </div>
                    <h2 className="font-display font-bold text-xl">Select a conversation</h2>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm">
                      Choose a chat from the sidebar or add a new contact to message directly inside
                      ANURAG CHAT.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddContact(true)}
                      className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
                    >
                      <UserPlus className="w-4 h-4" />
                      Add Contact & Start Chat
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeScreen === 'contacts' && (
            <motion.div
              key="contacts"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full"
            >
              <ContactsScreen
                currentUser={currentUser}
                contacts={allKnownUsers}
                savedContacts={savedContacts}
                blockedUids={privateUser?.blockedUids || []}
                onOpenAddContact={() => setShowAddContact(true)}
                onStartDirectChat={handleStartDirectChat}
                onChatSavedContact={handleChatSavedContact}
                onDeleteSavedContact={handleDeleteSavedContact}
                onStartCall={handleStartCall}
                onToggleBlock={handleToggleBlock}
              />
            </motion.div>
          )}

          {activeScreen === 'groups' && (
            <motion.div
              key="groups"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full"
            >
              <GroupsScreen
                currentUser={currentUser}
                groups={chats.filter((c) => c.type === 'group')}
                contacts={allKnownUsers}
                onOpenChat={(chatId) => {
                  setActiveChatId(chatId);
                  setActiveScreen('chats');
                }}
                onCreateGroup={handleCreateGroup}
              />
            </motion.div>
          )}

          {activeScreen === 'calls' && (
            <motion.div
              key="calls"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full"
            >
              <CallsScreen
                currentUser={currentUser}
                calls={calls}
                contacts={allKnownUsers}
                onStartCall={handleStartCall}
              />
            </motion.div>
          )}

          {activeScreen === 'status' && (
            <motion.div
              key="status"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full"
            >
              <StatusScreen
                currentUser={currentUser}
                statuses={statuses}
                linkedContactUids={savedContacts
                  .map((sc) => sc.linkedUid || '')
                  .filter(Boolean)}
              />
            </motion.div>
          )}

          {activeScreen === 'whatsapp' && (
            <motion.div
              key="whatsapp"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full"
            >
              <WhatsAppBridgeScreen />
            </motion.div>
          )}

          {activeScreen === 'profile' && (
            <motion.div
              key="profile"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full"
            >
              <ProfileScreen
                currentUser={currentUser}
                privateUser={privateUser}
                allUsers={allKnownUsers}
                onDeliverInAppOtp={deliverAnuragChatOtpMessage}
                onUnblockUser={handleToggleBlock}
                onSignOut={handleSignOut}
              />
            </motion.div>
          )}

          {activeScreen === 'settings' && (
            <motion.div
              key="settings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full"
            >
              <SettingsScreen
                currentUser={currentUser}
                privateUser={privateUser}
                chats={chats}
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode(!darkMode)}
                notificationsEnabled={notificationsEnabled}
                onRequestNotifications={handleRequestNotifications}
                ownerLockRecord={ownerLockRecord}
                onOpenOwnerLockSetup={() => setShowOwnerLockSetup(true)}
                onLockNow={() => setIsAppLocked(true)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Tab Navigation (hidden inside active chat room) */}
      {!isInsideMobileChat && (
        <nav className="lg:hidden h-14 pb-safe border-t border-zinc-200 dark:border-emerald-500/15 bg-white/95 dark:bg-[#080d0b]/95 backdrop-blur-md grid grid-cols-5 shrink-0 z-30">
          {mobileTabs.map((tab) => {
            const active = activeScreen === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveScreen(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Active Voice/Video Call Overlay */}
      {activeCall && (
        <ActiveCallOverlay
          call={activeCall}
          currentUid={currentUser.uid}
          onEndCall={handleEndCall}
        />
      )}

      {/* Add Contact Modal */}
      <AddContactModal
        open={showAddContact}
        onClose={() => setShowAddContact(false)}
        onSendContactOtp={handleSendContactOtp}
        onVerifyContactOtp={verifyContactOtpChallenge}
        onSaveContact={handleSaveContact}
      />

      {/* Owner Lock PIN Setup Modal */}
      <OwnerLockModal
        open={showOwnerLockSetup}
        uid={currentUser.uid}
        existingRecord={ownerLockRecord}
        onClose={() => setShowOwnerLockSetup(false)}
        onSaved={(rec) => {
          setOwnerLockRecord(rec);
          if (!rec) setIsAppLocked(false);
        }}
      />

      {/* Owner Lock Gate Overlay (Blocks all messages until App Owner unlocks) */}
      {isAppLocked && ownerLockRecord && (
        <OwnerLockOverlay
          currentUser={currentUser}
          lockRecord={ownerLockRecord}
          onUnlock={() => setIsAppLocked(false)}
          onResetAndSignOut={handleSignOut}
        />
      )}

      {/* Live ANURAG CHAT Incoming OTP Notification Banner */}
      {!isAppLocked && otpToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-md rounded-2xl border border-emerald-500/40 bg-[#0b120f]/95 text-white shadow-2xl backdrop-blur-xl p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-400">
                  ANURAG CHAT Security · {otpToast.title}
                </div>
                <p className="text-xs text-zinc-200 leading-relaxed mt-0.5">{otpToast.body}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOtpToast(null)}
              aria-label="Dismiss OTP notification"
              className="text-zinc-400 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-emerald-500/15">
            <span className="font-mono text-sm font-bold tracking-[0.25em] text-emerald-300">
              {otpToast.otpCode}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(otpToast.otpCode).catch(() => {});
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
              >
                Copy OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveChatId(otpToast.chatId);
                  setActiveScreen('chats');
                  setShowAddContact(false);
                }}
                className="px-2.5 py-1 rounded-lg border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-950/50"
              >
                Open Chat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Mode Indicator */}
      {!isOnline && (
        <div className="fixed bottom-16 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4" />
          <span>Offline Mode — Cached data active</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
