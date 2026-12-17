import React, { useRef, useState } from 'react';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Camera, Eye, Plus, Trash2, Type, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadMediaFile } from '../lib/api';
import { StatusUpdate, UserPublic } from '../types';

const STATUS_COLORS = ['#064e3b', '#0f172a', '#1e1b4b', '#3f1d2b', '#14532d'];

interface StatusScreenProps {
  currentUser: UserPublic;
  statuses: StatusUpdate[];
  linkedContactUids: string[];
}

export const StatusScreen: React.FC<StatusScreenProps> = ({
  currentUser,
  statuses,
  linkedContactUids,
}) => {
  const [composerMode, setComposerMode] = useState<'none' | 'text'>('none');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [shareScope, setShareScope] = useState<'my_contacts' | 'only_me'>('my_contacts');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeStory, setActiveStory] = useState<{
    authorName: string;
    caption?: string;
    mediaUrl?: string;
    bgColor?: string;
    viewedByCount?: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const buildVisibleTo = () => {
    if (shareScope === 'only_me') {
      return [currentUser.uid];
    }
    return Array.from(new Set([currentUser.uid, ...linkedContactUids])).slice(0, 50);
  };

  const handlePublishTextStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim()) return;
    setError(null);
    const statusRef = doc(collection(db, 'statuses'));
    try {
      await setDoc(statusRef, {
        id: statusRef.id,
        authorId: currentUser.uid,
        authorName: currentUser.displayName,
        authorAvatar: currentUser.avatarUrl || '',
        type: 'text',
        caption: caption.trim().slice(0, 300),
        mediaUrl: '',
        bgColor,
        audience: 'contacts',
        visibleTo: buildVisibleTo(),
        viewedBy: [currentUser.uid],
        createdAt: serverTimestamp(),
      });
      setCaption('');
      setComposerMode('none');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `statuses/${statusRef.id}`);
    }
  };

  const handleImageStatusUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name);
      const statusRef = doc(collection(db, 'statuses'));
      await setDoc(statusRef, {
        id: statusRef.id,
        authorId: currentUser.uid,
        authorName: currentUser.displayName,
        authorAvatar: currentUser.avatarUrl || '',
        type: 'image',
        caption: caption.trim().slice(0, 300),
        mediaUrl: uploaded.url,
        bgColor: '#050807',
        audience: 'contacts',
        visibleTo: buildVisibleTo(),
        viewedBy: [currentUser.uid],
        createdAt: serverTimestamp(),
      });
      setCaption('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleOpenStatus = async (status: StatusUpdate) => {
    setActiveStory({
      authorName: status.authorName,
      caption: status.caption,
      mediaUrl: status.mediaUrl,
      bgColor: status.bgColor,
      viewedByCount: status.viewedBy.length,
    });
    if (!status.viewedBy.includes(currentUser.uid)) {
      try {
        await updateDoc(doc(db, 'statuses', status.id), {
          viewedBy: arrayUnion(currentUser.uid),
        });
      } catch {
        // Non-critical view count update
      }
    }
  };

  const handleDeleteStatus = async (statusId: string) => {
    try {
      await deleteDoc(doc(db, 'statuses', statusId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `statuses/${statusId}`);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-8 max-w-5xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Status Updates</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Share text reflections or photos with your contacts.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageStatusUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => setComposerMode(composerMode === 'text' ? 'none' : 'text')}
            className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-emerald-500/25 bg-white dark:bg-[#0b120f] text-sm font-medium flex items-center gap-2 hover:bg-zinc-50 dark:hover:bg-emerald-950/40"
          >
            <Type className="w-4 h-4 text-emerald-500" />
            Text Status
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center gap-2"
          >
            <Camera className="w-4 h-4" />
            {uploading ? 'Uploading...' : 'Photo Status'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-500">
          {error}
        </div>
      )}

      {/* Text Status Composer */}
      {composerMode === 'text' && (
        <form
          onSubmit={handlePublishTextStatus}
          className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] p-5 space-y-4"
        >
          <div
            style={{ backgroundColor: bgColor }}
            className="rounded-2xl p-6 min-h-[160px] flex items-center justify-center transition-colors"
          >
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write a status update..."
              rows={3}
              maxLength={300}
              className="w-full bg-transparent text-white placeholder:text-white/60 text-center text-lg font-display font-semibold focus:outline-none resize-none"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {STATUS_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setBgColor(color)}
                  aria-label={`Select background ${color}`}
                  style={{ backgroundColor: color }}
                  className={`w-7 h-7 rounded-full border-2 ${
                    bgColor === color ? 'border-emerald-400 scale-110' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={shareScope}
                onChange={(e) => setShareScope(e.target.value as 'my_contacts' | 'only_me')}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-xs"
              >
                <option value="my_contacts">My Added Contacts</option>
                <option value="only_me">Only Me / Private Draft</option>
              </select>
              <button
                type="submit"
                className="min-h-[38px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Publish
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Live Community Statuses */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">
          Recent Updates ({statuses.length})
        </h2>
        {statuses.length === 0 ? (
          <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#0b120f] p-8 text-center text-sm text-zinc-500">
            No live status updates posted yet. Publish a text or photo status above.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {statuses.map((st) => (
              <div
                key={st.id}
                className="rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => handleOpenStatus(st)}
                  style={{ backgroundColor: st.bgColor || '#064e3b' }}
                  className="relative h-56 w-full flex items-center justify-center p-5 text-white text-center overflow-hidden group"
                >
                  {st.type === 'image' && st.mediaUrl ? (
                    <>
                      <img
                        src={st.mediaUrl}
                        alt={st.caption || st.authorName}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      {st.caption && (
                        <p className="relative z-10 mt-auto text-sm font-medium text-white">
                          {st.caption}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="font-display font-semibold text-base leading-snug">
                      {st.caption}
                    </p>
                  )}
                </button>
                <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{st.authorName}</div>
                    <div className="text-zinc-500 dark:text-zinc-400 flex items-center gap-1 tabular-nums">
                      <Eye className="w-3 h-3" /> {st.viewedBy.length} views
                    </div>
                  </div>
                  {st.authorId === currentUser.uid && (
                    <button
                      type="button"
                      onClick={() => handleDeleteStatus(st.id)}
                      aria-label="Delete status"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Fullscreen Story Modal */}
      {activeStory && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div
            style={{ backgroundColor: activeStory.bgColor || '#050807' }}
            className="relative w-full max-w-md h-[78vh] rounded-3xl overflow-hidden border border-emerald-500/30 flex flex-col justify-between p-6 text-white"
          >
            {activeStory.mediaUrl && (
              <>
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || activeStory.authorName}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/60" />
              </>
            )}

            <div className="relative z-10 flex items-center justify-between">
              <div>
                <div className="font-display font-bold text-base">{activeStory.authorName}</div>
                {activeStory.viewedByCount !== undefined && (
                  <div className="text-xs text-zinc-300 tabular-nums">
                    {activeStory.viewedByCount} views
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveStory(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-black/40 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeStory.caption && (
              <div className="relative z-10 text-center my-auto px-4">
                <p className="text-xl font-display font-semibold leading-snug drop-shadow">
                  {activeStory.caption}
                </p>
              </div>
            )}
            <div className="relative z-10" />
          </div>
        </div>
      )}
    </div>
  );
};
