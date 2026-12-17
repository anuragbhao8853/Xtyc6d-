import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  PhoneOutgoing,
  Video,
  VideoOff,
} from 'lucide-react';
import { CallRecord, UserPublic } from '../types';

interface CallsScreenProps {
  currentUser: UserPublic;
  calls: CallRecord[];
  contacts: UserPublic[];
  onStartCall: (peer: UserPublic, type: 'voice' | 'video') => void;
}

export const CallsScreen: React.FC<CallsScreenProps> = ({
  currentUser,
  calls,
  contacts,
  onStartCall,
}) => {
  const otherContacts = contacts.filter((u) => u.uid !== currentUser.uid);

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-8 max-w-5xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Voice & Video Calls</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Encrypted audio and video calls with live call history synced to Firestore.
        </p>
      </div>

      {/* Quick Dial Contacts */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">Quick Dial</h2>
        {otherContacts.length === 0 ? (
          <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#0b120f] p-6 text-sm text-zinc-500">
            No added contacts on ANURAG CHAT yet. Add a contact by phone number to start voice or video calls.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {otherContacts.map((peer) => (
              <div
                key={peer.uid}
                className="p-4 rounded-2xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{peer.displayName}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    @{peer.username}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartCall(peer, 'voice')}
                    aria-label={`Voice call ${peer.displayName}`}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 flex items-center justify-center"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(peer, 'video')}
                    aria-label={`Video call ${peer.displayName}`}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 flex items-center justify-center"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Call History */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">
          Recent Call Log ({calls.length})
        </h2>
        {calls.length === 0 ? (
          <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#0b120f] p-8 text-center text-sm text-zinc-500">
            No call history yet. Start a voice or video call from above or inside any chat.
          </div>
        ) : (
          <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] divide-y divide-zinc-200 dark:divide-emerald-500/10">
            {calls.map((c) => {
              const outgoing = c.callerId === currentUser.uid;
              const peerName = outgoing ? c.calleeName : c.callerName;
              return (
                <div key={c.id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                      {outgoing ? (
                        <PhoneOutgoing className="w-4 h-4" />
                      ) : (
                        <PhoneIncoming className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{peerName}</div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {outgoing ? 'Outgoing' : 'Incoming'} · {c.type} · {c.status}
                        {c.durationSec > 0 ? ` · ${c.durationSec}s` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs text-zinc-500 tabular-nums shrink-0">
                    {c.type === 'video' ? (
                      <Video className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Phone className="w-4 h-4 text-emerald-500" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

interface ActiveCallOverlayProps {
  call: CallRecord;
  currentUid: string;
  onEndCall: (durationSec: number) => void;
}

export const ActiveCallOverlay: React.FC<ActiveCallOverlayProps> = ({
  call,
  currentUid,
  onEndCall,
}) => {
  const [muted, setMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(call.type === 'video');
  const [elapsed, setElapsed] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const peerName = call.callerId === currentUid ? call.calleeName : call.callerName;

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function initMedia() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.type === 'video',
        });
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current && call.type === 'video') {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (mounted) {
          setMediaError('Camera or microphone permission unavailable; call timer remains active.');
        }
      }
    }
    initMedia();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [call.type]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleVideo = () => {
    const next = !videoEnabled;
    setVideoEnabled(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const secs = String(elapsed % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 bg-[#050807]/95 backdrop-blur-xl flex flex-col items-center justify-between p-6 text-white">
      <div className="text-center mt-6">
        <div className="text-xs font-medium text-emerald-400">
          {call.type === 'video' ? 'Encrypted Video Call' : 'Encrypted Voice Call'}
        </div>
        <h2 className="mt-2 text-2xl font-display font-bold">{peerName}</h2>
        <p className="mt-1 text-sm text-zinc-400 tabular-nums font-mono">
          {mins}:{secs}
        </p>
      </div>

      <div className="w-full max-w-md flex-1 my-6 flex items-center justify-center">
        {call.type === 'video' && videoEnabled ? (
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full max-h-[55vh] rounded-3xl object-cover border border-emerald-500/30 bg-zinc-900"
          />
        ) : (
          <div className="w-36 h-36 rounded-full bg-emerald-500/15 border-2 border-emerald-500/40 flex items-center justify-center text-4xl font-display font-bold text-emerald-400">
            {peerName.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>

      {mediaError && <p className="text-xs text-amber-300 mb-3 text-center">{mediaError}</p>}

      <div className="flex items-center gap-4 mb-6">
        <button
          type="button"
          onClick={toggleMute}
          className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-colors ${
            muted
              ? 'bg-zinc-800 border-zinc-700 text-red-400'
              : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
          }`}
        >
          {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        {call.type === 'video' && (
          <button
            type="button"
            onClick={toggleVideo}
            className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-colors ${
              !videoEnabled
                ? 'bg-zinc-800 border-zinc-700 text-red-400'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
            }`}
          >
            {videoEnabled ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
          </button>
        )}

        <button
          type="button"
          onClick={() => onEndCall(elapsed)}
          className="w-16 h-14 rounded-2xl bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shadow-lg shadow-red-600/30"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
};
