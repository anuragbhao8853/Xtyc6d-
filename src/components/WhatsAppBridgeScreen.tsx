import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Link2,
  MessageSquare,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import {
  buildWaMeLink,
  fetchWhatsAppStatus,
  openContinueOnWhatsApp,
  sendWhatsAppBusinessMessage,
  shareToWhatsAppNative,
} from '../lib/api';
import { WhatsAppStatus } from '../types';

export const WhatsAppBridgeScreen: React.FC = () => {
  const [waPhone, setWaPhone] = useState('');
  const [waText, setWaText] = useState('Hello! Let us continue our conversation from ANURAG CHAT.');
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const [apiStatus, setApiStatus] = useState<WhatsAppStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [bizRecipient, setBizRecipient] = useState('');
  const [bizMessage, setBizMessage] = useState('');
  const [bizSending, setBizSending] = useState(false);
  const [bizResult, setBizResult] = useState<{ ok: boolean; text: string } | null>(null);

  const loadApiStatus = async () => {
    setLoadingStatus(true);
    try {
      const status = await fetchWhatsAppStatus();
      setApiStatus(status);
    } catch {
      setApiStatus({
        connected: false,
        authorized: false,
        mode: 'error',
        message: 'Unable to query WhatsApp Business Platform API status.',
      });
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadApiStatus();
  }, []);

  const generatedWaMe = buildWaMeLink(waPhone, waText);

  const handleNativeShare = async () => {
    const mode = await shareToWhatsAppNative({
      title: 'ANURAG CHAT',
      text: waText,
      url: window.location.origin,
    });
    setShareStatus(
      mode === 'native'
        ? 'Opened Android / OS native share sheet.'
        : 'Opened WhatsApp link fallback.'
    );
  };

  const handleSendBusinessApi = async (e: React.FormEvent) => {
    e.preventDefault();
    setBizResult(null);
    setBizSending(true);
    try {
      const res = await sendWhatsAppBusinessMessage(bizRecipient, bizMessage);
      setBizResult({
        ok: true,
        text: `Delivered via official Meta Cloud API (Message ID: ${res.messageId || 'accepted'}).`,
      });
      setBizMessage('');
    } catch (err) {
      setBizResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to send message.',
      });
    } finally {
      setBizSending(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-8 max-w-5xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">WhatsApp Integration</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Open WhatsApp directly with wa.me links, share media through Android’s native share
          sheet, or connect an authorized WhatsApp Business Platform account.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: Continue on WhatsApp + Native Android Share */}
        <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg">Direct Handoff & Sharing</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Official wa.me links and Android native sharing
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                Recipient WhatsApp Number (with country code, optional)
              </label>
              <input
                type="tel"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="+919876543210"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                Pre-filled Message or Invite Link
              </label>
              <textarea
                rows={3}
                value={waText}
                onChange={(e) => setWaText(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
              />
            </div>

            <div className="p-3 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 text-xs font-mono text-zinc-600 dark:text-zinc-300">
                <Link2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">{generatedWaMe}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(generatedWaMe).catch(() => {});
                  setShareStatus('wa.me link copied to clipboard.');
                }}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0"
              >
                Copy
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => openContinueOnWhatsApp(waPhone, waText)}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <span>Continue on WhatsApp</span>
              <ExternalLink className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNativeShare}
              className="min-h-[46px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/25 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-zinc-50 dark:hover:bg-emerald-950/40"
            >
              <Share2 className="w-4 h-4 text-emerald-500" />
              <span>Native Share</span>
            </button>
          </div>

          {shareStatus && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">{shareStatus}</p>
          )}
        </section>

        {/* Card 2: Official WhatsApp Business Platform API */}
        <section className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg">WhatsApp Business API</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Official Meta Cloud Platform verification
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadApiStatus}
              disabled={loadingStatus}
              aria-label="Refresh WhatsApp API status"
              className="min-h-[38px] min-w-[38px] rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-center"
            >
              <RefreshCw className={`w-4 h-4 ${loadingStatus ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Honest Authorization State */}
          {apiStatus?.authorized ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                <span>Authorized Business Account Connected</span>
              </div>
              <p className="text-zinc-700 dark:text-zinc-300">
                {apiStatus.verifiedName || 'Verified Business'}
                {apiStatus.displayPhoneNumber ? ` · ${apiStatus.displayPhoneNumber}` : ''}
                {apiStatus.qualityRating ? ` · Quality: ${apiStatus.qualityRating}` : ''}
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Not Connected / Authorization Required</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {apiStatus?.message ||
                  'No official WhatsApp Business Platform token is configured on the server.'}
              </p>
              <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
                ANURAG CHAT never simulates or bypasses WhatsApp authentication. Configure{' '}
                <code className="font-mono">WHATSAPP_ACCESS_TOKEN</code> and{' '}
                <code className="font-mono">WHATSAPP_PHONE_NUMBER_ID</code> in server secrets to
                enable official Business Cloud messaging.
              </p>
            </div>
          )}

          <form onSubmit={handleSendBusinessApi} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                Recipient Phone Number (E.164)
              </label>
              <input
                type="tel"
                value={bizRecipient}
                onChange={(e) => setBizRecipient(e.target.value)}
                disabled={!apiStatus?.authorized}
                placeholder="+14155552671"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                Official Business Message
              </label>
              <textarea
                rows={2}
                value={bizMessage}
                onChange={(e) => setBizMessage(e.target.value)}
                disabled={!apiStatus?.authorized}
                placeholder="Send an authorized WhatsApp Business message..."
                className="w-full p-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm disabled:opacity-50"
              />
            </div>

            {bizResult && (
              <div
                className={`p-3 rounded-xl text-xs ${
                  bizResult.ok
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'bg-red-500/10 text-red-500'
                }`}
              >
                {bizResult.text}
              </div>
            )}

            <button
              type="submit"
              disabled={!apiStatus?.authorized || bizSending || !bizRecipient || !bizMessage}
              className="w-full min-h-[44px] rounded-xl bg-zinc-900 dark:bg-emerald-600 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>{bizSending ? 'Sending...' : 'Send via Official WhatsApp Business API'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
