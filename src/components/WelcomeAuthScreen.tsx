import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  auth,
  createUserWithEmailAndPassword,
  googleProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from '../lib/firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface WelcomeAuthScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const WelcomeAuthScreen: React.FC<WelcomeAuthScreenProps> = ({
  darkMode,
  onToggleDarkMode,
}) => {
  const [authTab, setAuthTab] = useState<'google' | 'email' | 'phone'>('google');
  const [isSignUp, setIsSignUp] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneInput, setPhoneInput] = useState('+91');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const handleGoogleLogin = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password.trim()) {
      setError('Enter both email and password.');
      return;
    }
    setLoading(true);
    try {
      if (isSignUp) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
        }
        await sendEmailVerification(cred.user);
        setNotice(
          'Account created. Check your inbox and verify your email link before sending messages.'
        );
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user);
          setNotice('Please verify your email address via the link we just sent.');
        }
      }
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method). Use "Continue with Google" below for instant verified access, or enable Email/Password in your Firebase Console.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleaned = phoneInput.trim();
    if (!/^\+[1-9]\d{6,14}$/.test(cleaned)) {
      setError('Enter a valid international number starting with + (e.g. +919876543210).');
      return;
    }
    localStorage.setItem('anurag_pending_phone', cleaned);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Sign in with Google first, then verify your phone number via OTP.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#050807] text-zinc-900 dark:text-zinc-100 flex flex-col">
      {/* Top 3-zone bar */}
      <header className="w-full border-b border-zinc-200/80 dark:border-emerald-500/15 bg-white/80 dark:bg-[#080d0b]/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <div className="w-9 h-9 rounded-xl overflow-hidden border border-emerald-500/30 bg-[#091832] shrink-0">
              <img
                src="/assets/aistudio/1797160562386_34278ad8.png"
                alt="ANURAG CHAT icon"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.60]"
              />
            </div>
            <span className="font-display font-bold tracking-tight text-lg">ANURAG CHAT</span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <a href="#features" className="hover:text-emerald-600 dark:hover:text-emerald-400 whitespace-nowrap shrink-0">
              Messaging
            </a>
            <a href="#features" className="hover:text-emerald-600 dark:hover:text-emerald-400 whitespace-nowrap shrink-0">
              Encryption
            </a>
            <a href="#features" className="hover:text-emerald-600 dark:hover:text-emerald-400 whitespace-nowrap shrink-0">
              WhatsApp Bridge
            </a>
            <a href="#features" className="hover:text-emerald-600 dark:hover:text-emerald-400 whitespace-nowrap shrink-0">
              Android APK
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-emerald-950/40 transition-colors whitespace-nowrap shrink-0"
            >
              {darkMode ? 'Light Mode' : 'Dark Mode'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Layout */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Hero Showcase */}
        <section className="lg:col-span-7 relative rounded-3xl overflow-hidden border border-zinc-200 dark:border-emerald-500/20 bg-zinc-950 text-white flex flex-col justify-between p-7 sm:p-10 min-h-[420px]">
          <img
            src="/src/assets/images/welcome_hero_bg_1797093152811.jpg"
            alt="Obsidian and emerald refractive glass backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-70"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050807] via-[#050807]/65 to-[#050807]/40" />

          <div className="relative z-10">
            <p className="text-xs font-medium text-emerald-400 tracking-wide">
              Connect. Chat. Share.
            </p>
            <h1 className="mt-3 text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1] max-w-xl [text-wrap:balance]">
              Private messaging built for speed, clarity, and Android.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-zinc-300 max-w-lg leading-relaxed">
              Real-time 1:1 chats, admin-managed groups, voice notes, 24-hour status stories,
              end-to-end encryption, and direct WhatsApp handoff in one unified workspace.
            </p>
          </div>

          <div id="features" className="relative z-10 mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-white/10">
            <div>
              <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
                <Lock className="w-4 h-4" />
                <span>ECDH P-256 E2EE</span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Browser-native AES-256-GCM encryption for private chats and cloud backups.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
                <MessageSquare className="w-4 h-4" />
                <span>WhatsApp Bridge</span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Continue on WhatsApp via wa.me, Android Share Sheet, or Cloud Business API.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
                <Smartphone className="w-4 h-4" />
                <span>Android & Web Ready</span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Installable PWA with Capacitor APK build config included in the project.
              </p>
            </div>
          </div>
        </section>

        {/* Right Sign-In & Onboarding Card */}
        <section className="lg:col-span-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f]/95 backdrop-blur-xl p-6 sm:p-8 flex flex-col justify-between shadow-xl shadow-black/5 dark:shadow-emerald-950/20">
          <div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Welcome back</h2>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Sign in to sync chats, groups, calls, and encrypted keys.
                </p>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-500 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
            </div>

            {/* Auth Method Selector */}
            <div className="mt-6 grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#060a08] border border-zinc-200/70 dark:border-emerald-500/15">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('google');
                  setError(null);
                  setNotice(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  authTab === 'google'
                    ? 'bg-white dark:bg-emerald-600 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Google
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('phone');
                  setError(null);
                  setNotice(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  authTab === 'phone'
                    ? 'bg-white dark:bg-emerald-600 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Phone + OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('email');
                  setError(null);
                  setNotice(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  authTab === 'email'
                    ? 'bg-white dark:bg-emerald-600 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Email
              </button>
            </div>

            {error && (
              <div className="mt-4 p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-600 dark:text-red-300 leading-relaxed">
                {error}
              </div>
            )}

            {notice && (
              <div className="mt-4 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            {authTab === 'google' && (
              <div className="mt-6 space-y-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors shadow-lg shadow-emerald-600/20"
                >
                  <span>{loading ? 'Connecting account...' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Instant verified authentication via Firebase Auth. You can link and OTP-verify
                  your mobile number inside your Profile right after sign-in.
                </p>
              </div>
            )}

            {authTab === 'phone' && (
              <form onSubmit={handlePhoneOnboarding} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Mobile Number (with country code)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-zinc-100 dark:bg-[#060a08] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{loading ? 'Opening verification...' : 'Continue & Verify Number via OTP'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Signs into your Firebase account and immediately launches the 6-digit OTP
                  verification step for your mobile number.
                </p>
              </form>
            )}

            {authTab === 'email' && (
              <form onSubmit={handleEmailAuth} className="mt-6 space-y-3.5">
                {isSignUp && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Anurag Sharma"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#060a08] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-zinc-100 dark:bg-[#060a08] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#060a08] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
                >
                  {loading
                    ? 'Processing...'
                    : isSignUp
                      ? 'Create Account & Send Verification'
                      : 'Sign In with Email'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsSignUp(!isSignUp)}
                  className="w-full min-h-[40px] text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  {isSignUp ? 'Already have an account? Sign in' : 'Need an account? Sign up'}
                </button>
              </form>
            )}
          </div>

          {/* PWA / Android Install Footer inside card */}
          <div className="mt-6 pt-5 border-t border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between gap-3">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Android & Desktop App
              <span aria-hidden="true"> · </span>
              {isInstalled ? 'Installed' : 'Ready to install'}
            </div>
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-emerald-500/15 text-white dark:text-emerald-300 border border-emerald-500/25 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-800 dark:hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Install App
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                Tap Share → Add to Home Screen
              </span>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
