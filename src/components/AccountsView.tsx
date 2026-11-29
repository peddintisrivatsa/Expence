import React, { useMemo, useState } from 'react';
import { Landmark, Pencil, Plus, Trash2, Wallet, X } from 'lucide-react';
import { api } from '../services/api';
import type { Account, AccountType, Transaction } from '../types/finance';
import { getAccountVisual } from '../utils/accountStyles';
import { formatINR, paiseToInputValue } from '../utils/format';

interface AccountsViewProps {
  accounts: Account[];
  transactions: Transaction[];
  onAccountSaved: (account: Account, isEdit: boolean) => void;
  onDeleteAccount: (account: Account) => void;
  onViewAccountTransactions?: (accountId: string) => void;
}

const ACCOUNT_TYPES: AccountType[] = ['Savings', 'Current', 'Cash', 'Wallet', 'Credit card'];

export const AccountsView: React.FC<AccountsViewProps> = ({
  accounts,
  transactions,
  onAccountSaved,
  onDeleteAccount,
  onViewAccountTransactions,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('Savings');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const accountBalances = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; current: number }>();
    for (const acc of accounts) {
      map.set(acc.id, { income: 0, expense: 0, current: acc.opening_balance_paise });
    }
    for (const tx of transactions) {
      if (!tx.account_id) continue;
      const entry = map.get(tx.account_id);
      if (!entry) continue;
      if (tx.type === 'income') {
        entry.income += tx.amount_paise;
        entry.current += tx.amount_paise;
      } else {
        entry.expense += tx.amount_paise;
        entry.current -= tx.amount_paise;
      }
    }
    return map;
  }, [accounts, transactions]);

  const { totalAcrossAll, positiveTotal } = useMemo(() => {
    let total = 0;
    let pos = 0;
    for (const val of accountBalances.values()) {
      total += val.current;
      if (val.current > 0) pos += val.current;
    }
    return { totalAcrossAll: total, positiveTotal: pos };
  }, [accountBalances]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('Savings');
    setOpeningBalance('0');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setOpeningBalance(paiseToInputValue(acc.opening_balance_paise));
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Account name is required.');
      return;
    }
    const parsed = Number(openingBalance || '0');
    if (!Number.isFinite(parsed)) {
      setError('Enter a valid numeric opening balance.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        openingBalance: openingBalance.trim() || '0',
      };
      const saved = editing
        ? await api.updateAccount(editing.id, payload)
        : await api.createAccount(payload);
      onAccountSaved(saved, Boolean(editing));
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Bank Accounts &amp; Wallets
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            Separate live balances · Opening + Income − Expenses
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Bank Account
        </button>
      </div>

      {/* Total Balance Hero Card */}
      <div className="relative overflow-hidden rounded-3xl border border-white/30 bg-gradient-to-br from-indigo-600 via-violet-700 to-emerald-600 p-6 text-white shadow-[0_18px_38px_-12px_rgba(79,70,229,0.45)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-emerald-300/30 blur-2xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-indigo-100/85">
              Total Balance Across All Accounts
            </p>
            <p
              className={`mt-2 font-mono text-3xl font-bold tabular-nums sm:text-4xl ${
                totalAcrossAll >= 0 ? 'text-white' : 'text-rose-200'
              }`}
            >
              {formatINR(totalAcrossAll)}
            </p>
            <p className="mt-1 text-xs text-indigo-100/85">
              {accounts.length} active {accounts.length === 1 ? 'account' : 'accounts'}
            </p>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-md">
            <Wallet className="h-6 w-6 text-white" />
          </div>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="glass-panel rounded-3xl px-6 py-12 text-center">
          <Landmark className="mx-auto h-8 w-8 text-indigo-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            No bank accounts added yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add your Savings, Cash, UPI Wallet, or Credit Card to track balances separately.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            Add First Account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => {
            const stats = accountBalances.get(acc.id) || {
              income: 0,
              expense: 0,
              current: acc.opening_balance_paise,
            };
            const visual = getAccountVisual(acc.type);
            const TypeIcon = visual.icon;
            const sharePct =
              positiveTotal > 0 && stats.current > 0
                ? Math.min(100, Math.round((stats.current / positiveTotal) * 100))
                : 0;

            return (
              <div
                key={acc.id}
                className="glass-panel flex flex-col justify-between rounded-3xl p-5 transition-transform hover:-translate-y-0.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${visual.iconTileClass}`}
                      >
                        <TypeIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                          {acc.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {acc.type}
                          <span aria-hidden="true"> · </span>
                          {sharePct}% share
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(acc)}
                        aria-label={`Edit ${acc.name}`}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAccount(acc)}
                        aria-label={`Delete ${acc.name}`}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <p
                    className={`mt-4 font-mono text-2xl font-bold tabular-nums ${
                      stats.current >= 0
                        ? 'text-slate-900 dark:text-white'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatINR(stats.current)}
                  </p>

                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-indigo-950/10 dark:bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all ${visual.barClass}`}
                      style={{ width: `${sharePct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 space-y-1.5 border-t border-indigo-950/8 pt-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <div className="flex justify-between">
                    <span>Opening balance</span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatINR(acc.opening_balance_paise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total income</span>
                    <span className="font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
                      +{formatINR(stats.income)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total expenses</span>
                    <span className="font-mono text-rose-600 tabular-nums dark:text-rose-400">
                      -{formatINR(stats.expense)}
                    </span>
                  </div>
                  {onViewAccountTransactions && (
                    <button
                      type="button"
                      onClick={() => onViewAccountTransactions(acc.id)}
                      className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-indigo-200/70 bg-white/50 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 dark:border-white/15 dark:bg-white/5 dark:text-indigo-300 dark:hover:bg-white/10"
                    >
                      View Account Transactions
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Account Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-indigo-950/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel w-full rounded-t-3xl p-6 shadow-2xl sm:max-w-md sm:rounded-3xl">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                {editing ? 'Edit Bank Account' : 'Add Bank Account'}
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
              <div>
                <label
                  htmlFor="acc-name"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Account Name
                </label>
                <input
                  id="acc-name"
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. HDFC Savings, Wallet Cash"
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="acc-type"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Account Type
                </label>
                <select
                  id="acc-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as AccountType)}
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                >
                  {ACCOUNT_TYPES.map((t) => (
                    <option key={t} value={t} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="acc-opening"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Opening Balance (₹)
                </label>
                <input
                  id="acc-opening"
                  type="number"
                  step="0.01"
                  required
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  placeholder="0.00"
                  className="glass-input min-h-[44px] w-full rounded-xl px-3.5 font-mono text-sm tabular-nums"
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
                  {saving ? 'Saving...' : editing ? 'Save Account' : 'Add Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
