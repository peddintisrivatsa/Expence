import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import { api } from '../services/api';
import type { Budget, Category, Transaction } from '../types/finance';
import { formatINR, formatMonthLabel, paiseToInputValue } from '../utils/format';

interface BudgetsViewProps {
  budgets: Budget[];
  categories: Category[];
  transactions: Transaction[];
  selectedMonth: string;
  onBudgetSaved: (budget: Budget) => void;
  onDeleteBudget: (budget: Budget) => void;
}

export const BudgetsView: React.FC<BudgetsViewProps> = ({
  budgets,
  categories,
  transactions,
  selectedMonth,
  onBudgetSaved,
  onDeleteBudget,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState('');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.date.startsWith(selectedMonth)) {
        map.set(tx.category, (map.get(tx.category) || 0) + tx.amount_paise);
      }
    }
    return map;
  }, [transactions, selectedMonth]);

  const budgetRows = useMemo(() => {
    return budgets.map((b) => {
      const spent = spentByCategory.get(b.category) || 0;
      const pct = b.monthly_amount_paise > 0 ? (spent / b.monthly_amount_paise) * 100 : 0;
      const remaining = b.monthly_amount_paise - spent;
      const status: 'ok' | 'warning' | 'over' =
        pct > 100 ? 'over' : pct >= 80 ? 'warning' : 'ok';
      return { budget: b, spent, pct, remaining, status };
    });
  }, [budgets, spentByCategory]);

  const openCreate = () => {
    const used = new Set(budgets.map((b) => b.category));
    const firstUnused =
      categories.find((c) => !used.has(c.name))?.name || categories[0]?.name || 'Food';
    setCategory(firstUnused);
    setMonthlyAmount('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (b: Budget) => {
    setCategory(b.category);
    setMonthlyAmount(paiseToInputValue(b.monthly_amount_paise));
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = Number(monthlyAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Monthly budget must be greater than ₹0.');
      return;
    }
    if (!category.trim()) {
      setError('Select a category.');
      return;
    }

    setSaving(true);
    try {
      const saved = await api.upsertBudget({
        category: category.trim(),
        monthlyAmount: monthlyAmount.trim(),
      });
      onBudgetSaved(saved);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save budget.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Monthly Budgets
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            Tracking spending for {formatMonthLabel(selectedMonth)}
            <span aria-hidden="true"> · </span>
            Alerts at 80% used
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Set Category Budget
        </button>
      </div>

      {budgetRows.length === 0 ? (
        <div className="glass-panel rounded-3xl px-6 py-12 text-center">
          <Target className="mx-auto h-8 w-8 text-indigo-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            No category budgets set yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Set a monthly limit for Food, Transport, Shopping, or any category to get early 80%
            alerts.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            Set First Budget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {budgetRows.map(({ budget, spent, pct, remaining, status }) => {
            const clampedWidth = Math.min(100, Math.max(0, pct));
            return (
              <div key={budget.id} className="glass-panel rounded-3xl p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {budget.category}
                    </h3>
                    <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {formatINR(spent)} spent of {formatINR(budget.monthly_amount_paise)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(budget)}
                      aria-label={`Edit ${budget.category} budget`}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBudget(budget)}
                      aria-label={`Delete ${budget.category} budget`}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-indigo-950/10 dark:bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all ${
                      status === 'over'
                        ? 'bg-gradient-to-r from-rose-500 to-rose-600'
                        : status === 'warning'
                          ? 'bg-gradient-to-r from-amber-400 to-amber-500'
                          : 'bg-gradient-to-r from-indigo-500 to-emerald-500'
                    }`}
                    style={{ width: `${clampedWidth}%` }}
                  />
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      status === 'over'
                        ? 'text-rose-600 dark:text-rose-400'
                        : status === 'warning'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {status === 'over' ? (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Over budget by {formatINR(Math.abs(remaining))}
                      </>
                    ) : status === 'warning' ? (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5" />
                        80%+ used ({formatINR(remaining)} left)
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        On track ({formatINR(remaining)} left)
                      </>
                    )}
                  </span>

                  <span className="font-mono font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                    {Math.round(pct)}%
                  </span>
                </div>
              </div>
            );
          })}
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
                Set Monthly Budget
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
                  htmlFor="budget-category"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Category
                </label>
                <select
                  id="budget-category"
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
                  htmlFor="budget-amount"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Monthly Limit (₹)
                </label>
                <input
                  id="budget-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={monthlyAmount}
                  onChange={(e) => setMonthlyAmount(e.target.value)}
                  placeholder="e.g. 8000"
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
                  {saving ? 'Saving...' : 'Save Budget'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
