import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { api } from '../services/api';
import type { Account, Category, Transaction, TransactionType } from '../types/finance';
import { getTodayISO, paiseToInputValue } from '../utils/format';

interface TransactionModalProps {
  open: boolean;
  editing: Transaction | null;
  categories: Category[];
  accounts: Account[];
  onClose: () => void;
  onSaved: (tx: Transaction, isEdit: boolean) => void;
  onCategoryAdded: (cat: Category) => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  editing,
  categories,
  accounts,
  onClose,
  onSaved,
  onCategoryAdded,
}) => {
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [note, setNote] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAddingCategory(false);
    setNewCategoryName('');

    if (editing) {
      setType(editing.type);
      setAmount(paiseToInputValue(editing.amount_paise));
      setCategory(editing.category);
      setAccountId(editing.account_id || '');
      setDate(editing.date);
      setNote(editing.note || '');
    } else {
      setType('expense');
      setAmount('');
      setCategory(categories[0]?.name || 'Food');
      setAccountId(accounts[0]?.id || '');
      setDate(getTodayISO());
      setNote('');
    }
  }, [open, editing, categories, accounts]);

  if (!open) return null;

  const handleAddCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setError('Enter a category name first.');
      return;
    }
    setError(null);
    try {
      const created = await api.createCategory(trimmed);
      onCategoryAdded(created);
      setCategory(created.name);
      setNewCategoryName('');
      setAddingCategory(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add category.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Please enter a valid amount greater than ₹0.');
      return;
    }
    if (!category.trim()) {
      setError('Please select a category.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Please choose a valid date.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type,
        amount: amount.trim(),
        category: category.trim(),
        accountId,
        date,
        note: note.trim(),
      };
      const saved = editing
        ? await api.updateTransaction(editing.id, payload)
        : await api.createTransaction(payload);
      onSaved(saved, Boolean(editing));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-indigo-950/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="glass-panel max-h-[92vh] w-full overflow-y-auto rounded-t-3xl p-6 shadow-2xl sm:max-w-lg sm:rounded-3xl">
        <div className="mb-5 flex items-center justify-between">
          <h2
            id="tx-modal-title"
            className="text-lg font-semibold text-slate-900 dark:text-white"
          >
            {editing ? 'Edit Transaction' : 'Add Transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-indigo-500/10 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-indigo-950/5 p-1 dark:bg-white/5">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`min-h-[42px] rounded-xl text-sm font-semibold transition-all ${
                type === 'expense'
                  ? 'bg-white text-rose-600 shadow-sm dark:bg-rose-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => setType('income')}
              className={`min-h-[42px] rounded-xl text-sm font-semibold transition-all ${
                type === 'income'
                  ? 'bg-white text-emerald-700 shadow-sm dark:bg-emerald-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Income
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="tx-amount"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Amount (₹)
              </label>
              <input
                id="tx-amount"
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
                htmlFor="tx-date"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Date
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="tx-category"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Category
              </label>
              <button
                type="button"
                onClick={() => setAddingCategory((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline dark:text-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                {addingCategory ? 'Cancel custom' : 'New category'}
              </button>
            </div>

            {addingCategory ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g. Fuel, Gifts, Freelance"
                  maxLength={50}
                  className="glass-input min-h-[44px] flex-1 rounded-xl px-3.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="min-h-[44px] rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
                >
                  Add
                </button>
              </div>
            ) : (
              <select
                id="tx-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                    {cat.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label
              htmlFor="tx-account"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Bank Account / Wallet
            </label>
            <select
              id="tx-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="glass-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
            >
              <option value="" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                No account selected
              </option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  {acc.name} ({acc.type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="tx-note"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Note (optional)
            </label>
            <input
              id="tx-note"
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Groceries at BigBasket, Metro card top-up"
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

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200/80 bg-white/60 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition-opacity hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
