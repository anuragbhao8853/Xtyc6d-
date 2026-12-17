import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound, Phone, ShieldCheck, UserPlus, X } from 'lucide-react';

interface AddContactModalProps {
  open: boolean;
  onClose: () => void;
  onSendContactOtp: (displayName: string, phone: string) => Promise<{ target: string }>;
  onVerifyContactOtp: (phone: string, code: string) => Promise<{ verified: boolean; target: string }>;
  onSaveContact: (input: {
    displayName: string;
    phone: string;
    notes: string;
    openChatImmediately: boolean;
  }) => Promise<{ linkedToRegisteredUser: boolean }>;
}

export const AddContactModal: React.FC<AddContactModalProps> = ({
  open,
  onClose,
  onSendContactOtp,
  onVerifyContactOtp,
  onSaveContact,
}) => {
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [openChat, setOpenChat] = useState(true);
  const [otpCode, setOtpCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setStep('details');
    setOtpCode('');
    setError(null);
    setStatusMsg(null);
    onClose();
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setStatusMsg(null);

    if (!displayName.trim()) {
      setError('Enter a contact name.');
      return;
    }
    const digits = phone.replace(/[^\d]/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setError('Enter a valid phone number (7 to 15 digits, e.g. +919876543210).');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await onSendContactOtp(displayName.trim(), phone.trim());
      setStep('otp');
      setOtpCode('');
      setStatusMsg(
        `6-digit OTP sent to your ANURAG CHAT Security inbox for adding ${displayName.trim()} (${res.target}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP to ANURAG CHAT.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanCode = otpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Enter the 6-digit OTP sent to your ANURAG CHAT.');
      return;
    }

    setSaving(true);
    try {
      const verifyRes = await onVerifyContactOtp(phone.trim(), cleanCode);
      if (!verifyRes.verified) {
        setError('OTP verification failed.');
        return;
      }

      const res = await onSaveContact({
        displayName: displayName.trim(),
        phone: verifyRes.target || phone.trim(),
        notes: notes.trim(),
        openChatImmediately: openChat,
      });

      setStatusMsg(
        res.linkedToRegisteredUser
          ? 'Contact verified & matched an existing ANURAG CHAT account!'
          : 'Contact verified & saved! Messages route to WhatsApp until they install ANURAG CHAT.'
      );
      setStep('details');
      setDisplayName('');
      setPhone('');
      setNotes('');
      setOtpCode('');
      if (openChat) {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify OTP or save contact.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={step === 'details' ? handleRequestOtp : handleVerifyAndSave}
        className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0b120f] border border-zinc-200 dark:border-emerald-500/25 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              {step === 'otp' ? <ShieldCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="font-display font-bold text-lg">
                {step === 'otp' ? 'Verify Contact OTP' : 'Add New Contact'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {step === 'otp'
                  ? 'Enter the 6-digit OTP delivered to your ANURAG CHAT'
                  : 'OTP will be sent to your ANURAG CHAT before saving'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close add contact"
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
        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusMsg}</span>
          </div>
        )}

        {step === 'details' ? (
          <>
            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">Contact Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Rahul Sharma"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                Phone Number (with country code)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                Note (Optional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Friend / Team / Client"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={openChat}
                onChange={(e) => setOpenChat(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Open chat immediately after saving</span>
            </label>

            <button
              type="submit"
              disabled={sendingOtp}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {sendingOtp ? 'Sending OTP to ANURAG CHAT...' : 'Send OTP to ANURAG CHAT'}
            </button>
          </>
        ) : (
          <>
            <div className="p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/15 text-xs space-y-1">
              <div className="font-semibold text-zinc-800 dark:text-zinc-100">{displayName}</div>
              <div className="text-zinc-500 dark:text-zinc-400">{phone}</div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                6-Digit OTP from ANURAG CHAT
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-emerald-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit OTP"
                  className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-base font-mono tracking-[0.35em] focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {saving ? 'Verifying & Saving...' : 'Verify OTP & Save Contact'}
            </button>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setStep('details');
                  setError(null);
                  setStatusMsg(null);
                }}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Edit Details
              </button>
              <button
                type="button"
                disabled={sendingOtp}
                onClick={() => handleRequestOtp()}
                className="min-h-[38px] px-3 rounded-xl text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-50"
              >
                {sendingOtp ? 'Resending...' : 'Resend OTP'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
};
