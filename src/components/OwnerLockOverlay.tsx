import React, { useState } from 'react';
import {
  CheckCircle2,
  Delete,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { hashOwnerPin, verifyOwnerPin } from '../lib/crypto';
import { UserPublic } from '../types';

export interface OwnerLockRecord {
  salt: string;
  hash: string;
  hidePreviews: boolean;
  lockOnBackground: boolean;
}

export function getOwnerLockStorageKey(uid: string): string {
  return `anurag_owner_lock_v1_${uid}`;
}

export function loadOwnerLockRecord(uid: string): OwnerLockRecord | null {
  try {
    const raw = localStorage.getItem(getOwnerLockStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OwnerLockRecord>;
    if (!parsed.salt || !parsed.hash) return null;
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      hidePreviews: parsed.hidePreviews !== false,
      lockOnBackground: parsed.lockOnBackground !== false,
    };
  } catch {
    return null;
  }
}

export function saveOwnerLockRecord(uid: string, record: OwnerLockRecord): void {
  localStorage.setItem(getOwnerLockStorageKey(uid), JSON.stringify(record));
}

export function clearOwnerLockRecord(uid: string): void {
  localStorage.removeItem(getOwnerLockStorageKey(uid));
}

interface OwnerLockOverlayProps {
  currentUser: UserPublic;
  lockRecord: OwnerLockRecord;
  onUnlock: () => void;
  onResetAndSignOut: () => Promise<void>;
}

export const OwnerLockOverlay: React.FC<OwnerLockOverlayProps> = ({
  currentUser,
  lockRecord,
  onUnlock,
  onResetAndSignOut,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const attemptUnlock = async (candidatePin: string) => {
    if (candidatePin.length < 4) {
      setError('Enter your 4 to 6 digit Owner PIN.');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const ok = await verifyOwnerPin(
        currentUser.uid,
        candidatePin,
        lockRecord.salt,
        lockRecord.hash
      );
      if (ok) {
        setPin('');
        onUnlock();
      } else {
        setError('Incorrect Owner PIN. Only the app owner can view messages.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (pin.length >= 6 || checking) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void attemptUnlock(pin);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-[#050807] text-white flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-3xl border border-emerald-500/25 bg-[#0b120f] p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display font-bold text-xl tracking-tight">ANURAG CHAT Locked</h1>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              Only app owner <strong className="text-zinc-200">{currentUser.displayName}</strong> can
              unlock and view messages on this device.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <KeyRound className="w-4 h-4 text-emerald-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6));
                setError(null);
              }}
              placeholder="Enter 4-6 digit Owner PIN"
              className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#050807] border border-emerald-500/25 text-center text-lg font-mono tracking-[0.4em] text-white placeholder:text-xs placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="min-h-[46px] rounded-xl bg-[#050807] border border-emerald-500/15 hover:border-emerald-500/40 text-base font-semibold tabular-nums transition-colors"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPin('')}
              className="min-h-[46px] rounded-xl bg-[#050807] border border-emerald-500/15 text-xs text-zinc-400 hover:text-white"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="min-h-[46px] rounded-xl bg-[#050807] border border-emerald-500/15 hover:border-emerald-500/40 text-base font-semibold tabular-nums"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Backspace"
              className="min-h-[46px] rounded-xl bg-[#050807] border border-emerald-500/15 text-zinc-300 hover:text-white flex items-center justify-center"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>

          <button
            type="submit"
            disabled={checking || pin.length < 4}
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Unlock className="w-4 h-4" />
            <span>{checking ? 'Verifying...' : 'Unlock Messages'}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-emerald-500/15 text-center space-y-2">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="text-xs text-zinc-400 hover:text-emerald-300"
            >
              Forgot Owner PIN or switch account?
            </button>
          ) : (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs space-y-2">
              <p className="text-amber-200 leading-relaxed">
                Resetting your device PIN requires signing out and verifying your account again.
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 rounded-lg border border-white/15 text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearOwnerLockRecord(currentUser.uid);
                    void onResetAndSignOut();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out & Reset
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface OwnerLockModalProps {
  open: boolean;
  uid: string;
  existingRecord: OwnerLockRecord | null;
  onClose: () => void;
  onSaved: (record: OwnerLockRecord | null) => void;
}

export const OwnerLockModal: React.FC<OwnerLockModalProps> = ({
  open,
  uid,
  existingRecord,
  onClose,
  onSaved,
}) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [hidePreviews, setHidePreviews] = useState(existingRecord?.hidePreviews ?? true);
  const [lockOnBackground, setLockOnBackground] = useState(
    existingRecord?.lockOnBackground ?? true
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{4,6}$/.test(pin)) {
      setError('Enter a numeric Owner PIN between 4 and 6 digits.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Owner PINs do not match.');
      return;
    }

    setSaving(true);
    try {
      const { salt, hash } = await hashOwnerPin(uid, pin);
      const next: OwnerLockRecord = {
        salt,
        hash,
        hidePreviews,
        lockOnBackground,
      };
      saveOwnerLockRecord(uid, next);
      setPin('');
      setConfirmPin('');
      onSaved(next);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDisable = () => {
    clearOwnerLockRecord(uid);
    onSaved(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0b120f] border border-zinc-200 dark:border-emerald-500/25 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg">Owner Message Lock</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Only the app owner can view messages on this phone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Owner Lock setup"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-500">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-zinc-500 mb-1">
            {existingRecord ? 'New Owner PIN (4–6 digits)' : 'Set Owner PIN (4–6 digits)'}
          </label>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
            placeholder="••••"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm font-mono tracking-[0.35em]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-500 mb-1">
            Confirm Owner PIN
          </label>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
            placeholder="••••"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm font-mono tracking-[0.35em]"
          />
        </div>

        <div className="space-y-2.5 pt-1">
          <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={hidePreviews}
              onChange={(e) => setHidePreviews(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span className="flex items-center gap-1.5">
              <EyeOff className="w-3.5 h-3.5 text-emerald-500" />
              Hide message previews in chat list & alerts
            </span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={lockOnBackground}
              onChange={(e) => setLockOnBackground(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>Auto-lock messages when switching away from app</span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saving ? 'Saving PIN...' : existingRecord ? 'Update Owner PIN' : 'Enable Owner Lock'}</span>
          </button>
          {existingRecord && (
            <button
              type="button"
              onClick={handleDisable}
              className="min-h-[44px] px-4 rounded-xl border border-red-500/25 text-red-500 text-xs font-semibold hover:bg-red-500/10"
            >
              Remove PIN
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
