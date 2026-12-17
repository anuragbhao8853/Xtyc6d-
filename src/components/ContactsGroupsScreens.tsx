import React, { useState } from 'react';
import {
  Ban,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Share2,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { openContinueOnWhatsApp, shareAppInviteToPhone } from '../lib/api';
import { Chat, SavedContact, UserPublic } from '../types';

interface ContactsScreenProps {
  currentUser: UserPublic;
  contacts: UserPublic[];
  savedContacts: SavedContact[];
  blockedUids: string[];
  onOpenAddContact: () => void;
  onStartDirectChat: (peer: UserPublic) => Promise<void>;
  onChatSavedContact: (contact: SavedContact) => Promise<void>;
  onDeleteSavedContact: (contactId: string) => Promise<void>;
  onStartCall: (peer: UserPublic, type: 'voice' | 'video') => void;
  onToggleBlock: (uid: string) => Promise<void>;
}

export const ContactsScreen: React.FC<ContactsScreenProps> = ({
  currentUser,
  contacts,
  savedContacts,
  blockedUids,
  onOpenAddContact,
  onStartDirectChat,
  onChatSavedContact,
  onDeleteSavedContact,
  onStartCall,
  onToggleBlock,
}) => {
  const [search, setSearch] = useState('');

  const filteredSaved = savedContacts.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.displayName.toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-8 max-w-5xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Contacts</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Starts from zero on every phone. Add contacts by phone number to message privately inside ANURAG CHAT.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your contacts..."
              className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#0b120f] border border-zinc-200 dark:border-emerald-500/20 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="button"
            onClick={onOpenAddContact}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            Add Contact
          </button>
        </div>
      </div>

      {/* Saved Personal Contacts */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">
          Your Added Contacts ({filteredSaved.length})
        </h2>

        {filteredSaved.length === 0 ? (
          <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#0b120f] p-8 text-center space-y-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              No saved contacts yet. Add a contact by phone number to start chatting inside ANURAG CHAT.
            </p>
            <button
              type="button"
              onClick={onOpenAddContact}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              Add First Contact
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredSaved.map((sc) => {
              const linkedUser = sc.linkedUid
                ? contacts.find((u) => u.uid === sc.linkedUid)
                : undefined;
              const isJoined = Boolean(sc.linkedUid);
              const isBlocked = linkedUser ? blockedUids.includes(linkedUser.uid) : false;
              return (
                <div
                  key={sc.id}
                  className="p-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center font-bold shrink-0">
                        {sc.displayName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-base truncate">
                          {sc.displayName}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {sc.phone || sc.email || 'Saved contact'}
                          {isJoined ? ' · On ANURAG CHAT' : ' · Uses WhatsApp until on app'}
                        </div>
                        {sc.notes && (
                          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300 truncate">
                            {sc.notes}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedContact(sc.id)}
                      aria-label={`Remove ${sc.displayName}`}
                      className="min-h-[36px] min-w-[36px] rounded-xl text-zinc-400 hover:text-red-500 hover:bg-red-500/10 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200 dark:border-emerald-500/10">
                    <button
                      type="button"
                      onClick={() => onChatSavedContact(sc)}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {isJoined ? 'Message in App' : 'Message / WhatsApp'}
                    </button>
                    {linkedUser && (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartCall(linkedUser, 'voice')}
                          aria-label="Voice call"
                          className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(linkedUser, 'video')}
                          aria-label="Video call"
                          className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-emerald-500/20 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleBlock(linkedUser.uid)}
                          className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
                            isBlocked
                              ? 'border-red-500/30 bg-red-500/10 text-red-500'
                              : 'border-zinc-200 dark:border-emerald-500/20 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          <Ban className="w-3.5 h-3.5" />
                          {isBlocked ? 'Unblock' : 'Block'}
                        </button>
                      </>
                    )}
                    {!isJoined && (
                      <button
                        type="button"
                        onClick={() => shareAppInviteToPhone(sc.displayName, sc.phone)}
                        className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
                      >
                        <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
                        Invite Phone
                      </button>
                    )}
                    {sc.phone && (
                      <button
                        type="button"
                        onClick={() =>
                          openContinueOnWhatsApp(
                            sc.phone,
                            `Hi ${sc.displayName}, let's chat on ANURAG CHAT: ${window.location.origin}`
                          )
                        }
                        aria-label="Open on WhatsApp"
                        className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-emerald-950/40"
                      >
                        <Share2 className="w-3.5 h-3.5 text-emerald-500" />
                        WhatsApp
                      </button>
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

interface GroupsScreenProps {
  currentUser: UserPublic;
  groups: Chat[];
  contacts: UserPublic[];
  onOpenChat: (chatId: string) => void;
  onCreateGroup: (name: string, description: string, memberIds: string[]) => Promise<void>;
}

export const GroupsScreen: React.FC<GroupsScreenProps> = ({
  currentUser,
  groups,
  contacts,
  onOpenChat,
  onCreateGroup,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onCreateGroup(name.trim(), description.trim(), selectedUids);
      setName('');
      setDescription('');
      setSelectedUids([]);
      setShowCreate(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Group Channels</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Collaborate with admin role controls, pinned updates, and file sharing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Group
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#0b120f] p-10 text-center space-y-3">
          <p className="text-sm text-zinc-500">
            You are not in any groups yet. Create a group to manage members and admins.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groups.map((grp) => {
            const isAdmin = grp.adminIds.includes(currentUser.uid);
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => onOpenChat(grp.id)}
                className="p-5 rounded-3xl border border-zinc-200 dark:border-emerald-500/20 bg-white dark:bg-[#0b120f] text-left hover:border-emerald-500/50 transition-colors space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-base truncate">{grp.name}</div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {grp.memberIds.length} members · {grp.adminIds.length} admins
                      </div>
                    </div>
                  </div>
                  {isAdmin && (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0">
                      <Shield className="w-3.5 h-3.5" /> Admin
                    </span>
                  )}
                </div>
                {grp.description && (
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">
                    {grp.description}
                  </p>
                )}
                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate pt-2 border-t border-zinc-200 dark:border-emerald-500/10">
                  {grp.lastMessageText || 'No messages yet'}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Group Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0b120f] border border-zinc-200 dark:border-emerald-500/25 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">Create New Group</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">Group Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Engineering Core"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Release coordination and media updates"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#050807] border border-zinc-200 dark:border-emerald-500/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1.5">
                Add Members
              </label>
              <div className="max-h-44 overflow-y-auto space-y-1.5">
                {contacts
                  .filter((u) => u.uid !== currentUser.uid)
                  .map((u) => {
                    const checked = selectedUids.includes(u.uid);
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => toggleMember(u.uid)}
                        className={`w-full min-h-[40px] px-3 rounded-xl border text-left text-xs flex items-center justify-between ${
                          checked
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                            : 'border-zinc-200 dark:border-emerald-500/15'
                        }`}
                      >
                        <span>{u.displayName}</span>
                        <span>{checked ? 'Selected' : 'Add'}</span>
                      </button>
                    );
                  })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
            >
              {submitting ? 'Creating Group...' : 'Create Group'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
