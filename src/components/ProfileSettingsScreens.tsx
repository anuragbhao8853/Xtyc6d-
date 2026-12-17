import React, { useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Bell,
  Camera,
  CheckCircle2,
  CloudUpload,
  Download,
  Laptop,
  Lock,
  LogOut,
  Moon,
  Phone,
  Shield,
  Smartphone,
  Sun,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { decryptBackupPayload, encryptBackupPayload, hashPhoneCandidates } from '../lib/crypto';
import { requestOtpChallenge, uploadMediaFile, verifyOtpChallenge } from '../lib/api';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { OwnerLockRecord } from './OwnerLockOverlay';
import { Chat, CloudBackup, LastSeenPrivacy, Message, UserPrivate, UserPublic } from '../types';

interface ProfileScreenProps {
  currentUser: UserPublic;
  privateUser: UserPrivate | null;
  allUsers: UserPublic[];
  onDeliverInAppOtp?: (params: { title: string; body: string; otpCode: string }) => Promise<void>;
  onUnblockUser: (uid: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  currentUser,
  privateUser,
  allUsers,
  onDeliverInAppOtp,
  onUnblockUser,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [about, setAbout] = useState(currentUser.about || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl || '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // OTP phone verification state
  const pendingPhone = localStorage.getItem('anurag_pending_phone') || privateUser?.phone || '+91';
  const [phoneInput, setPhoneInput] = useState(pendingPhone);
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [previewHint, setPreviewHint] = useState<string | null>(null);
  const [otpStatus, setOtpStatus] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedMsg(null);
    const cleanUsername = username.trim().replace(/[^a-zA-Z0-9_.\-]/g, '').slice(0, 40);
    if (!displayName.trim() || cleanUsername.length < 2) {
      setErrorMsg('Display name is required and username must be at least 2 valid characters.');
      return;
    }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'usersPublic', currentUser.uid), {
        displayName: displayName.trim().slice(0, 80),
        username: cleanUsername,
        about: about.trim().slice(0, 200),
        avatarUrl: avatarUrl.slice(0, 512),
        updatedAt: serverTimestamp(),
      });
      setSavedMsg('Profile updated successfully.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `usersPublic/${currentUser.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const uploaded = await uploadMediaFile(file, file.name);
      setAvatarUrl(uploaded.url);
      await updateDoc(doc(db, 'usersPublic', currentUser.uid), {
        avatarUrl: uploaded.url,
        updatedAt: serverTimestamp(),
      });
      setSavedMsg('Profile photo updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload avatar');
    }
  };

  const handleRequestOtp = async () => {
    setOtpStatus(null);
    setErrorMsg(null);
    try {
      const res = await requestOtpChallenge(phoneInput.trim(), 'phone');
      setOtpSent(true);
      const otpCodeToDeliver = res.inAppOtpCode || res.previewCode || '';
      setPreviewHint(res.previewCode || null);
      if (res.deliveryMode !== 'sms' && otpCodeToDeliver && onDeliverInAppOtp) {
        await onDeliverInAppOtp({
          title: 'Phone Verification OTP',
          body: `Your ANURAG CHAT phone verification OTP for ${res.target} is ${otpCodeToDeliver}. Valid for 5 minutes.`,
          otpCode: otpCodeToDeliver,
        });
      }
      setOtpStatus(
        res.deliveryMode === 'sms'
          ? `6-digit OTP sent via SMS to ${res.target}.`
          : `6-digit OTP delivered to your ANURAG CHAT Security chat for ${res.target}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'OTP request failed');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await verifyOtpChallenge(phoneInput.trim(), otpCode.trim());
      if (res.verified) {
        await updateDoc(doc(db, 'usersPrivate', currentUser.uid), {
          phone: res.target,
          phoneVerified: true,
          updatedAt: serverTimestamp(),
        });
        const phoneHashes = await hashPhoneCandidates(res.target);
        await Promise.all(
          phoneHashes.map((phoneHash) =>
            setDoc(doc(db, 'lookupIndex', phoneHash), {
              hashId: phoneHash,
              uid: currentUser.uid,
              updatedAt: serverTimestamp(),
            })
          )
        );
        localStorage.removeItem('anurag_pending_phone');
        setOtpSent(false);
        setOtpCode('');
        setPreviewHint(null);
        setOtpStatus(`Verified phone number ${res.target} linked to your account.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'OTP verification failed');
    }
  };

  const blockedUsers = (privateUser?.blockedUids || []).map(
    (uid) => allUsers.find((u) => u.uid === uid) || { uid, displayName: uid.slice(0, 10), username: 'user' }
  );

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-8 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">User Profile</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Manage your identity, OTP-verified phone number, and blocked contacts.
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[42px] px-4 rounded-xl border border-red-500/25 text-red-500 hover:bg-red-500/10 text-xs font-semibold flex items-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-500">
          {errorMsg}
        </div>
      )}
      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-300">
          {savedMsg}
        </div>
      )}

      {/* Profile Editor Card */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="relative w-20 h-20 shrink-0">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-20 h-20 rounded-3xl object-cover border border-emerald-500/30"
              />
            ) : (
              <div className="w-20 h-20 rounded-3xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center text-2xl font-bold">
                {displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Change avatar"
              className="absolute -bottom-1 -right-1 w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg truncate">{currentUser.displayName}</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              @{currentUser.username}
              {privateUser?.email ? ` · ${privateUser.email}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-500 mb-1">About / Bio Status</label>
          <input
            type="text"
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            maxLength={200}
            placeholder="Available on ANURAG CHAT"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
        >
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      {/* Phone Number & Secure OTP Verification */}
      <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Phone className="w-5 h-5 text-emerald-500" />
            <h2 className="font-display font-bold text-base">Phone Number & OTP Verification</h2>
          </div>
          {privateUser?.phoneVerified && (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> Verified
            </span>
          )}
        </div>

        {!privateUser?.phoneVerified && (
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            Verify your mobile number via OTP below so anyone who has your number receives &amp;
            sends messages directly inside ANURAG CHAT instead of falling back to WhatsApp.
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="+919876543210"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
          />
          <button
            type="button"
            onClick={handleRequestOtp}
            className="min-h-[44px] px-5 rounded-xl bg-zinc-900 dark:bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap"
          >
            Send 6-Digit OTP
          </button>
        </div>

        {otpStatus && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400">{otpStatus}</p>
        )}
        {previewHint && (
          <p className="text-xs font-mono bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-xl text-emerald-700 dark:text-emerald-300">
            Preview OTP Code: {previewHint}
          </p>
        )}

        {otpSent && (
          <form onSubmit={handleVerifyOtp} className="flex gap-3">
            <input
              type="text"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="Enter 6-digit OTP"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm font-mono tracking-widest"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Verify OTP
            </button>
          </form>
        )}
      </section>

      {/* Blocked Contacts */}
      <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-3">
        <h2 className="font-display font-bold text-base">
          Blocked Users ({blockedUsers.length})
        </h2>
        {blockedUsers.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            You have not blocked any accounts.
          </p>
        ) : (
          <div className="space-y-2">
            {blockedUsers.map((u) => (
              <div
                key={u.uid}
                className="px-4 py-3 rounded-xl border border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between"
              >
                <span className="text-sm font-medium">{u.displayName}</span>
                <button
                  type="button"
                  onClick={() => onUnblockUser(u.uid)}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

interface SettingsScreenProps {
  currentUser: UserPublic;
  privateUser: UserPrivate | null;
  chats: Chat[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  notificationsEnabled: boolean;
  onRequestNotifications: () => Promise<void>;
  ownerLockRecord: OwnerLockRecord | null;
  onOpenOwnerLockSetup: () => void;
  onLockNow: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  currentUser,
  privateUser,
  chats,
  darkMode,
  onToggleDarkMode,
  notificationsEnabled,
  onRequestNotifications,
  ownerLockRecord,
  onOpenOwnerLockSetup,
  onLockNow,
}) => {
  const [lastSeenPrivacy, setLastSeenPrivacy] = useState<LastSeenPrivacy>(
    currentUser.lastSeenPrivacy
  );
  const [readReceipts, setReadReceipts] = useState(currentUser.readReceiptsEnabled);
  const [searchable, setSearchable] = useState(currentUser.searchable);
  const [privacyStatus, setPrivacyStatus] = useState<string | null>(null);

  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const handleSavePrivacy = async () => {
    setPrivacyStatus(null);
    try {
      await updateDoc(doc(db, 'usersPublic', currentUser.uid), {
        lastSeenPrivacy,
        readReceiptsEnabled: readReceipts,
        searchable,
        updatedAt: serverTimestamp(),
      });
      setPrivacyStatus('Privacy preferences saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `usersPublic/${currentUser.uid}`);
    }
  };

  const handleCreateCloudBackup = async () => {
    if (backupPassphrase.trim().length < 6) {
      setBackupStatus('Enter a passphrase of at least 6 characters to encrypt your backup.');
      return;
    }
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const exportRows: Array<{ chatId: string; chatName: string; messages: Message[] }> = [];
      let totalMsgs = 0;

      for (const c of chats.slice(0, 20)) {
        const msgSnap = await getDocs(
          query(collection(db, 'chats', c.id, 'messages'), limit(50))
        );
        const msgs = msgSnap.docs.map((d) => d.data() as Message);
        totalMsgs += msgs.length;
        exportRows.push({
          chatId: c.id,
          chatName: c.name || 'Direct Chat',
          messages: msgs,
        });
      }

      const encryptedBackup = await encryptBackupPayload(
        JSON.stringify({ exportedAt: new Date().toISOString(), chats: exportRows }),
        backupPassphrase.trim()
      );

      await setDoc(doc(db, 'backups', currentUser.uid), {
        uid: currentUser.uid,
        encryptedBackup: encryptedBackup.slice(0, 490000),
        messageCount: totalMsgs,
        chatCount: exportRows.length,
        updatedAt: serverTimestamp(),
      });

      setBackupStatus(
        `Encrypted cloud backup saved (${exportRows.length} chats, ${totalMsgs} messages).`
      );
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (backupPassphrase.trim().length < 6) {
      setBackupStatus('Enter your backup passphrase to decrypt and download.');
      return;
    }
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const snap = await getDoc(doc(db, 'backups', currentUser.uid));
      if (!snap.exists()) {
        setBackupStatus('No cloud backup exists yet for this account.');
        return;
      }
      const data = snap.data() as CloudBackup;
      const decryptedJson = await decryptBackupPayload(
        data.encryptedBackup,
        backupPassphrase.trim()
      );
      const blob = new Blob([decryptedJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `anurag-chat-backup-${currentUser.username}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupStatus('Decrypted backup JSON downloaded.');
    } catch {
      setBackupStatus('Incorrect passphrase or no backup found.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-8 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Security</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Customize theme, privacy controls, notifications, cloud backups, and Android app setup.
        </p>
      </div>

      {/* Appearance & Notifications */}
      <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
        <h2 className="font-display font-bold text-base">Appearance & Alerts</h2>

        <div className="flex items-center justify-between gap-4 py-2">
          <div className="flex items-center gap-3">
            {darkMode ? (
              <Moon className="w-5 h-5 text-emerald-500" />
            ) : (
              <Sun className="w-5 h-5 text-emerald-600" />
            )}
            <div>
              <div className="text-sm font-semibold">Theme Mode</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Switch between emerald obsidian dark mode and clean light mode
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="min-h-[40px] px-4 rounded-xl bg-zinc-100 dark:bg-emerald-500/15 border border-zinc-200 dark:border-emerald-500/25 text-xs font-semibold"
          >
            {darkMode ? 'Switch to Light' : 'Switch to Dark'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-2 border-t border-zinc-200 dark:border-emerald-500/10">
          <div className="flex items-center gap-3">
            <Bell className="w-5 h-5 text-emerald-500" />
            <div>
              <div className="text-sm font-semibold">Real-Time Message Notifications</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {notificationsEnabled
                  ? 'Browser push alerts enabled for incoming chats'
                  : 'Enable desktop and Android browser alerts'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestNotifications}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
          >
            {notificationsEnabled ? 'Enabled' : 'Enable Alerts'}
          </button>
        </div>
      </section>

      {/* Owner Message Lock (App Lock) */}
      <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-emerald-500" />
            <div>
              <h2 className="font-display font-bold text-base">Owner Message Lock</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Require your personal Owner PIN before anyone on this phone can view messages
              </p>
            </div>
          </div>
          {ownerLockRecord && (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Active
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onOpenOwnerLockSetup}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
          >
            <Shield className="w-4 h-4" />
            {ownerLockRecord ? 'Manage Owner PIN' : 'Set Owner PIN'}
          </button>
          {ownerLockRecord && (
            <button
              type="button"
              onClick={onLockNow}
              className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/25 text-xs font-semibold flex items-center gap-2 hover:bg-zinc-50 dark:hover:bg-emerald-950/40"
            >
              <Lock className="w-4 h-4 text-emerald-500" />
              Lock Messages Now
            </button>
          )}
        </div>
      </section>

      {/* Privacy Settings */}
      <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-emerald-500" />
          <h2 className="font-display font-bold text-base">Privacy Controls</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              Last Seen & Online Visibility
            </label>
            <select
              value={lastSeenPrivacy}
              onChange={(e) => setLastSeenPrivacy(e.target.value as LastSeenPrivacy)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
            >
              <option value="everyone">Everyone</option>
              <option value="contacts">Contacts Only</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>

          <div className="flex flex-col justify-center space-y-2.5">
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={readReceipts}
                onChange={(e) => setReadReceipts(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Send Read Receipts</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={searchable}
                onChange={(e) => setSearchable(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Allow phone lookup by saved contacts</span>
            </label>
          </div>
        </div>

        {privacyStatus && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400">{privacyStatus}</p>
        )}

        <button
          type="button"
          onClick={handleSavePrivacy}
          className="min-h-[42px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
        >
          Save Privacy Settings
        </button>
      </section>

      {/* Encrypted Cloud Backup */}
      <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <CloudUpload className="w-5 h-5 text-emerald-500" />
          <h2 className="font-display font-bold text-base">Encrypted Cloud Message Backup</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Backups are encrypted in your browser with PBKDF2 + AES-256-GCM before saving to
          Firestore.
        </p>

        <input
          type="password"
          value={backupPassphrase}
          onChange={(e) => setBackupPassphrase(e.target.value)}
          placeholder="Backup encryption passphrase (min 6 chars)"
          className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
        />

        {backupStatus && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400">{backupStatus}</p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={backupBusy}
            onClick={handleCreateCloudBackup}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-2"
          >
            <Lock className="w-4 h-4" />
            Save Encrypted Cloud Backup
          </button>
          <button
            type="button"
            disabled={backupBusy}
            onClick={handleDownloadBackup}
            className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/25 text-xs font-semibold flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            Restore & Download JSON
          </button>
        </div>
      </section>

      {/* Multi-Device & Android APK */}
      <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Laptop className="w-5 h-5 text-emerald-500" />
          <h2 className="font-display font-bold text-base">Multi-Device & Android APK</h2>
        </div>
        <div className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1.5">
          <div>
            Active Session · {navigator.platform || 'Browser'} · Real-time Firestore sync enabled
          </div>
          {privateUser?.phone && <div>Linked Phone · {privateUser.phone}</div>}
          <div>
            Capacitor Android package ID: <code className="font-mono">com.anuragchat.messenger</code>{' '}
            (see <code className="font-mono">ANDROID_APK_GUIDE.md</code> for Gradle APK build steps).
          </div>
        </div>

        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={install}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <Smartphone className="w-4 h-4" />
            Install ANURAG CHAT on This Device
          </button>
        )}
        {!isInstalled && !isInstallable && isIOS && (
          <p className="text-xs text-emerald-500">
            iOS Safari: Tap Share → Add to Home Screen to install ANURAG CHAT.
          </p>
        )}
      </section>
    </div>
  );
};
