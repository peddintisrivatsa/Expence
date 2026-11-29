import React, { useMemo, useState } from 'react';
import { CalendarClock, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { api } from '../services/api';
import type { Account, Category, RecurringRule } from '../types/finance';
import { formatINR, formatMonthLabel, paiseToInputValue } from '../utils/format';

interface RecurringViewProps {
  recurring: RecurringRule[];
  categories: Category[];
  accounts: Account[];
  onRuleSaved: (rule: RecurringRule, isEdit: boolean, generatedCount: number) => void;
  onDeleteRule: (rule: RecurringRule) => void;
  onSyncNow: () => Promise<void>;
}

export const RecurringView: React.FC<RecurringViewProps> = ({
  recurring,
  categories,
  accounts,
  onRuleSaved,
  onDeleteRule,
  onSyncNow,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Rent');
  const [accountId, setAccountId] = useState('');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const totalMonthlyPaise = useMemo(
    () => recurring.reduce((sum, r) => sum + r.amount_paise, 0),
    [recurring]
  );

  const openCreate = () => {
    setEditing(null);
    setAmount('');
    setCategory(categories.find((c) => c.name === 'Rent')?.name || categories[0]?.name || 'Rent');
    setAccountId(accounts[0]?.id || '');
    setDayOfMonth('1');
    setNote('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (rule: RecurringRule) => {
    setEditing(rule);
    setAmount(paiseToInputValue(rule.amount_paise));
    setCategory(rule.category);
    setAccountId(rule.account_id || '');
    setDayOfMonth(String(rule.day_of_month));
    setNote(rule.note || '');
    setError(null);
    setModalOpen(true);
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmt = Number(amount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setError('Amount must be greater than ₹0.');
      return;
    }
    const dayNum = Number(dayOfMonth);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 28) {
      setError('Day of month must be between 1 and 28.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        amount: amount.trim(),
        category: category.trim(),
        accountId,
        dayOfMonth: dayNum,
        note: note.trim(),
      };
      if (editing) {
        const updated = await api.updateRecurring(editing.id, payload);
        onRuleSaved(updated, true, 0);
      } else {
        const res = await api.createRecurring(payload);
        onRuleSaved(res.rule, false, res.generated);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save recurring rule.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Recurring Monthly Expenses
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            Monthly total{' '}
            <span className="font-mono font-semibold text-indigo-700 tabular-nums dark:text-emerald-400">
              {formatINR(totalMonthlyPaise)}
            </span>
            <span aria-hidden="true"> · </span>
            Auto-generates missed months on open
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="glass-panel inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50 dark:text-slate-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 text-indigo-600 dark:text-indigo-400 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Checking...' : 'Check Due Now'}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Recurring
          </button>
        </div>
      </div>

      {recurring.length === 0 ? (
        <div className="glass-panel rounded-3xl px-6 py-12 text-center">
          <CalendarClock className="mx-auto h-8 w-8 text-indigo-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            No recurring expenses configured
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add rent, broadband, SIPs, or subscriptions (days 1–28) so they are logged
            automatically each month.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            Add First Recurring Rule
          </button>
        </div>
      ) : (
        <div className="glass-panel overflow-hidden rounded-3xl">
          <div className="divide-y divide-indigo-950/6 dark:divide-white/8">
            {recurring.map((rule) => {
              const acc = rule.account_id ? accountMap.get(rule.account_id) : null;
              return (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-indigo-500/5 dark:hover:bg-white/5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-300">
                      <CalendarClock className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {rule.note || rule.category}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {rule.category}
                        <span aria-hidden="true"> · </span>
                        Every month on day {rule.day_of_month}
                        <span aria-hidden="true"> · </span>
                        {acc ? acc.name : 'No account'}
                        <span aria-hidden="true"> · </span>
                        {rule.last_generated_month
                          ? `Last posted ${formatMonthLabel(rule.last_generated_month)}`
                          : 'Pending first run'}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                      {formatINR(rule.amount_paise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEdit(rule)}
                      aria-label={`Edit recurring ${rule.note || rule.category}`}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule)}
                      aria-label={`Delete recurring ${rule.note || rule.category}`}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-indigo-950/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel w-full rounded-t-3xl p-6 shadow-2xl sm:max-w-md sm:rounded-3xl">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                {editing ? 'Edit Recurring Expense' : 'Add Recurring Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 hover:bg-indigo-500/10 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="rec-amount"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Amount (₹)
                  </label>
                  <input
                    id="rec-amount"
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
                    htmlFor="rec-day"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Day of Month (1–28)
                  </label>
                  <input
                    id="rec-day"
                    type="number"
                    min="1"
                    max="28"
                    required
                    value={dayOfMonth}
                    onChange={(e) => setDayOfMonth(e.target.value)}
                    className="glass-input min-h-[44px] w-full rounded-xl px-3.5 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="rec-category"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Category
                </label>
                <select
                  id="rec-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rec-account"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Bank Account / Wallet
                </label>
                <select
                  id="rec-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                >
                  <option value="" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                    No account selected
                  </option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      {a.name} ({a.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rec-note"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Note
                </label>
                <input
                  id="rec-note"
                  type="text"
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. House Rent, JioFiber, Netflix"
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-400/30 dark:text-rose-200"
                >
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200/80 bg-white/60 px-4 text-sm font-medium text-slate-700 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Recurring'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
