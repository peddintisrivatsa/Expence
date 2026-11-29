import React, { useMemo, useState } from 'react';
import { HandCoins, PiggyBank, Plus, Trash2, Users, X } from 'lucide-react';
import { api } from '../services/api';
import type { Friend, FriendEntry, FriendEntryKind } from '../types/finance';
import { formatDisplayDate, formatINR, getTodayISO } from '../utils/format';

interface FriendsViewProps {
  friends: Friend[];
  friendEntries: FriendEntry[];
  onFriendAdded: (friend: Friend) => void;
  onDeleteFriend: (friend: Friend) => void;
  onEntryAdded: (entry: FriendEntry) => void;
  onDeleteEntry: (entry: FriendEntry) => void;
}

const KIND_LABELS: Record<FriendEntryKind, string> = {
  owes_me: 'Friend owes me',
  i_owe: 'I owe friend',
  saved_in: 'Savings deposit (with me)',
  saved_out: 'Savings withdrawal',
};

const AVATAR_TONES = [
  'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300',
  'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300',
  'bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-300',
  'bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300',
  'bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300',
];

export const FriendsView: React.FC<FriendsViewProps> = ({
  friends,
  friendEntries,
  onFriendAdded,
  onDeleteFriend,
  onEntryAdded,
  onDeleteEntry,
}) => {
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [newFriendName, setNewFriendName] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);
  const [friendError, setFriendError] = useState<string | null>(null);

  const [entryModalFriend, setEntryModalFriend] = useState<Friend | null>(null);
  const [kind, setKind] = useState<FriendEntryKind>('owes_me');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [note, setNote] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);

  const statsByFriend = useMemo(() => {
    const map = new Map<
      string,
      { netOwedToMePaise: number; savingsHeldPaise: number; entries: FriendEntry[] }
    >();
    for (const f of friends) {
      map.set(f.id, { netOwedToMePaise: 0, savingsHeldPaise: 0, entries: [] });
    }
    for (const entry of friendEntries) {
      const bucket = map.get(entry.friend_id);
      if (!bucket) continue;
      bucket.entries.push(entry);
      if (entry.kind === 'owes_me') bucket.netOwedToMePaise += entry.amount_paise;
      else if (entry.kind === 'i_owe') bucket.netOwedToMePaise -= entry.amount_paise;
      else if (entry.kind === 'saved_in') bucket.savingsHeldPaise += entry.amount_paise;
      else if (entry.kind === 'saved_out') bucket.savingsHeldPaise -= entry.amount_paise;
    }
    return map;
  }, [friends, friendEntries]);

  const totals = useMemo(() => {
    let totalNetOwedToMe = 0;
    let totalSavingsHeld = 0;
    for (const val of statsByFriend.values()) {
      totalNetOwedToMe += val.netOwedToMePaise;
      totalSavingsHeld += val.savingsHeldPaise;
    }
    return { totalNetOwedToMe, totalSavingsHeld };
  }, [statsByFriend]);

  const activeFriend = useMemo(() => {
    if (friends.length === 0) return null;
    if (selectedFriendId) {
      const found = friends.find((f) => f.id === selectedFriendId);
      if (found) return found;
    }
    return friends[0];
  }, [friends, selectedFriendId]);

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setFriendError(null);
    const trimmed = newFriendName.trim();
    if (!trimmed) {
      setFriendError('Enter a friend name.');
      return;
    }
    setAddingFriend(true);
    try {
      const created = await api.createFriend(trimmed);
      onFriendAdded(created);
      setSelectedFriendId(created.id);
      setNewFriendName('');
    } catch (err) {
      setFriendError(err instanceof Error ? err.message : 'Could not add friend.');
    } finally {
      setAddingFriend(false);
    }
  };

  const openEntryModal = (friend: Friend, initialKind: FriendEntryKind = 'owes_me') => {
    setEntryModalFriend(friend);
    setKind(initialKind);
    setAmount('');
    setDate(getTodayISO());
    setNote('');
    setEntryError(null);
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryModalFriend) return;
    setEntryError(null);

    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEntryError('Amount must be greater than ₹0.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setEntryError('Please enter a valid date.');
      return;
    }

    setSavingEntry(true);
    try {
      const created = await api.createFriendEntry(entryModalFriend.id, {
        kind,
        amount: amount.trim(),
        date,
        note: note.trim(),
      });
      onEntryAdded(created);
      setEntryModalFriend(null);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSavingEntry(false);
    }
  };

  const formatOwedSentence = (friendName: string, netPaise: number) => {
    if (netPaise > 0) return `${friendName} owes you ${formatINR(netPaise)}`;
    if (netPaise < 0) return `You owe ${friendName} ${formatINR(Math.abs(netPaise))}`;
    return 'Settled up (₹0.00)';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Friends &amp; Held Savings
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            Track shared IOUs and savings friends keep with you
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="glass-panel flex items-start justify-between gap-4 rounded-3xl p-5">
          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Total Net Owed to You
            </p>
            <p
              className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                totals.totalNetOwedToMe >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {totals.totalNetOwedToMe >= 0 ? '' : '-'}
              {formatINR(Math.abs(totals.totalNetOwedToMe))}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {totals.totalNetOwedToMe >= 0
                ? 'Net receivable across all friends'
                : 'Net amount you owe overall'}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
            <HandCoins className="h-5 w-5" />
          </div>
        </div>

        <div className="glass-panel flex items-start justify-between gap-4 rounded-3xl p-5">
          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Friends&apos; Savings Held by You
            </p>
            <p className="mt-2 font-mono text-2xl font-bold text-indigo-700 tabular-nums dark:text-indigo-300">
              {formatINR(totals.totalSavingsHeld)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Deposits minus withdrawals across {friends.length}{' '}
              {friends.length === 1 ? 'friend' : 'friends'}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300">
            <PiggyBank className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Add Friend Form */}
      <form
        onSubmit={handleAddFriend}
        className="glass-panel flex flex-col gap-2 rounded-3xl p-4 sm:flex-row sm:items-center"
      >
        <label htmlFor="add-friend-name" className="sr-only">
          Friend Name
        </label>
        <input
          id="add-friend-name"
          type="text"
          maxLength={80}
          value={newFriendName}
          onChange={(e) => setNewFriendName(e.target.value)}
          placeholder="Add friend by name (e.g. Ravi, Sneha)..."
          className="glass-input min-h-[44px] flex-1 rounded-xl px-3.5 text-sm"
        />
        <button
          type="submit"
          disabled={addingFriend}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition-opacity hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {addingFriend ? 'Adding...' : 'Add Friend'}
        </button>
      </form>
      {friendError && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {friendError}
        </p>
      )}

      {friends.length === 0 ? (
        <div className="glass-panel rounded-3xl px-6 py-12 text-center">
          <Users className="mx-auto h-8 w-8 text-indigo-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            No friends added yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add a friend above to start tracking split bills, IOUs, or savings held for them.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Friends List */}
          <div className="space-y-2.5 lg:col-span-5">
            {friends.map((friend, idx) => {
              const st = statsByFriend.get(friend.id) || {
                netOwedToMePaise: 0,
                savingsHeldPaise: 0,
                entries: [],
              };
              const isSelected = activeFriend?.id === friend.id;
              const initials =
                friend.name
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || '')
                  .join('') || 'FR';
              const tone = AVATAR_TONES[idx % AVATAR_TONES.length];

              return (
                <button
                  key={friend.id}
                  type="button"
                  onClick={() => setSelectedFriendId(friend.id)}
                  className={`glass-panel flex w-full items-start gap-3 rounded-2xl p-4 text-left transition-all ${
                    isSelected
                      ? 'ring-2 ring-indigo-500 dark:ring-indigo-400'
                      : 'hover:-translate-y-0.5'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xs font-bold ${
                      isSelected
                        ? 'bg-gradient-to-br from-indigo-600 to-emerald-600 text-white'
                        : tone
                    }`}
                  >
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {friend.name}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {st.entries.length} {st.entries.length === 1 ? 'entry' : 'entries'}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-xs font-medium tabular-nums ${
                        st.netOwedToMePaise > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : st.netOwedToMePaise < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatOwedSentence(friend.name, st.netOwedToMePaise)}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      Savings held: {formatINR(st.savingsHeldPaise)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Friend Detail & History */}
          {activeFriend && (
            <div className="glass-panel rounded-3xl p-5 lg:col-span-7">
              {(() => {
                const st = statsByFriend.get(activeFriend.id) || {
                  netOwedToMePaise: 0,
                  savingsHeldPaise: 0,
                  entries: [],
                };
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-indigo-950/8 pb-4 dark:border-white/10">
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                          {activeFriend.name}
                        </h3>
                        <p
                          className={`mt-1 text-sm font-medium tabular-nums ${
                            st.netOwedToMePaise > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : st.netOwedToMePaise < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {formatOwedSentence(activeFriend.name, st.netOwedToMePaise)}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          Savings currently held for {activeFriend.name}:{' '}
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {formatINR(st.savingsHeldPaise)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEntryModal(activeFriend, 'owes_me')}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Entry
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFriend(activeFriend)}
                          aria-label={`Delete friend ${activeFriend.name}`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200/80 bg-white/60 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-white/12 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* History */}
                    <div className="mt-4">
                      <h4 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Entry History
                      </h4>
                      {st.entries.length === 0 ? (
                        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                          No entries yet for {activeFriend.name}.
                        </p>
                      ) : (
                        <div className="divide-y divide-indigo-950/6 dark:divide-white/8">
                          {st.entries.map((entry) => {
                            const isPositiveForMeOrDeposit =
                              entry.kind === 'owes_me' || entry.kind === 'saved_in';
                            return (
                              <div
                                key={entry.id}
                                className="flex items-center justify-between gap-3 py-3"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                                    {entry.note || KIND_LABELS[entry.kind]}
                                  </p>
                                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                    {KIND_LABELS[entry.kind]}
                                    <span aria-hidden="true"> · </span>
                                    {formatDisplayDate(entry.date)}
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span
                                    className={`font-mono text-sm font-semibold tabular-nums ${
                                      isPositiveForMeOrDeposit
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {formatINR(entry.amount_paise)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteEntry(entry)}
                                    aria-label="Delete friend entry"
                                    className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Add Entry Modal */}
      {entryModalFriend && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-indigo-950/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel w-full rounded-t-3xl p-6 shadow-2xl sm:max-w-md sm:rounded-3xl">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Add Entry for {entryModalFriend.name}
              </h3>
              <button
                type="button"
                onClick={() => setEntryModalFriend(null)}
                aria-label="Close modal"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 hover:bg-indigo-500/10 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddEntry} className="space-y-4">
              <div>
                <label
                  htmlFor="fe-kind"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Entry Kind
                </label>
                <select
                  id="fe-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as FriendEntryKind)}
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                >
                  <option value="owes_me" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">Friend owes me (I lent / paid for them)</option>
                  <option value="i_owe" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">I owe friend (They lent / paid for me / settled)</option>
                  <option value="saved_in" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">Savings deposit (Friend gave me to hold)</option>
                  <option value="saved_out" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">Savings withdrawal (Returned to friend)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="fe-amount"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Amount (₹)
                  </label>
                  <input
                    id="fe-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="glass-input min-h-[44px] w-full rounded-xl px-3.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fe-date"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Date
                  </label>
                  <input
                    id="fe-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="fe-note"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Note (optional)
                </label>
                <input
                  id="fe-note"
                  type="text"
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Dinner split, Goa trip, Monthly safe-keep"
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                />
              </div>

              {entryError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-400/30 dark:text-rose-200"
                >
                  {entryError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModalFriend(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200/80 bg-white/60 px-4 text-sm font-medium text-slate-700 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="min-h-[44px] rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 disabled:opacity-60"
                >
                  {savingEntry ? 'Saving...' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
