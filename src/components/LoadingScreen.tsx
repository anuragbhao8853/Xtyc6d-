import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Lock } from 'lucide-react';

interface LoadingScreenProps {
  stage?: 'auth' | 'keys';
  status?: string;
  detail?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  stage = 'auth',
  status,
  detail,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const resolvedStatus =
    status ??
    (stage === 'keys' ? 'Syncing profile keys' : 'Initializing encrypted session');

  const resolvedDetail =
    detail ??
    (stage === 'keys'
      ? 'Preparing your private workspace'
      : 'Connecting securely to your account');

  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full relative overflow-hidden flex flex-col justify-between bg-zinc-50 dark:bg-[#050807] text-zinc-900 dark:text-zinc-100 px-6 py-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(16,185,129,0.12),transparent_58%)] dark:bg-[radial-gradient(circle_at_50%_42%,rgba(16,185,129,0.16),transparent_56%)]"
      />

      <div className="h-6" aria-hidden="true" />

      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="relative z-10 flex flex-col items-center text-center max-w-sm w-full mx-auto"
      >
        <div className="relative w-28 h-28 flex items-center justify-center mb-6">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-[32px] border border-emerald-500/20 dark:border-emerald-400/15 bg-white/60 dark:bg-[#0b120f]/70 shadow-lg shadow-emerald-950/10"
          />

          <motion.svg
            aria-hidden="true"
            viewBox="0 0 112 112"
            className="absolute inset-0 w-full h-full"
            animate={prefersReducedMotion ? undefined : { rotate: 360 }}
            transition={
              prefersReducedMotion
                ? undefined
                : { repeat: Infinity, duration: 2.2, ease: 'linear' }
            }
          >
            <defs>
              <linearGradient id="anuragLoaderArc" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.95" />
                <stop offset="60%" stopColor="#34d399" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
              </linearGradient>
            </defs>
            <circle
              cx="56"
              cy="56"
              r="50"
              fill="none"
              stroke="url(#anuragLoaderArc)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="110 210"
            />
          </motion.svg>

          <div className="relative w-20 h-20 rounded-[22px] overflow-hidden border border-emerald-500/35 bg-[#091832] shadow-xl shadow-emerald-950/30 flex items-center justify-center">
            {!logoFailed ? (
              <img
                src="/assets/aistudio/1797160562386_34278ad8.png"
                alt="ANURAG CHAT"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-cover scale-[1.60]"
              />
            ) : (
              <svg
                viewBox="0 0 40 40"
                className="w-10 h-10 text-emerald-400"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M20 5C11.716 5 5 11.09 5 18.6c0 4.21 2.104 7.977 5.42 10.465L9.2 35l6.435-2.852A16.4 16.4 0 0 0 20 32.2c8.284 0 15-6.09 15-13.6S28.284 5 20 5Z"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M15.5 23.5 20 13.5l4.5 10M17.1 20.3h5.8"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          ANURAG CHAT
        </h1>
        <p className="mt-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          Connect. Chat. Share.
        </p>

        <div className="mt-8 w-56 sm:w-64 h-1 rounded-full overflow-hidden bg-zinc-200 dark:bg-emerald-950/90 border border-zinc-300/60 dark:border-emerald-500/15">
          {prefersReducedMotion ? (
            <div className="h-full w-2/3 rounded-full bg-emerald-500" />
          ) : (
            <motion.div
              className="h-full w-2/5 rounded-full bg-gradient-to-r from-emerald-500/30 via-emerald-400 to-emerald-500/30"
              initial={{ x: '-100%' }}
              animate={{ x: '260%' }}
              transition={{
                repeat: Infinity,
                duration: 1.35,
                ease: 'easeInOut',
              }}
            />
          )}
        </div>

        <div className="mt-4 space-y-1">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {resolvedStatus}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{resolvedDetail}</p>
        </div>
      </motion.div>

      <div className="relative z-10 pb-safe flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>End-to-End Encrypted</span>
        <span aria-hidden="true">·</span>
        <span>Private Workspace</span>
      </div>
    </div>
  );
};
