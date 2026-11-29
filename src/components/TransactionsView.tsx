import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { Account, Category, Transaction } from '../types/finance';
import { exportTransactionsToCSV, exportTransactionsToPDF } from '../utils/export';
import { formatDisplayDate, formatINR, formatMonthLabel } from '../utils/format';

interface TransactionsViewProps {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  selectedMonth: string;
  initialAccountFilter?: string;
  onAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  accounts,
  categories,
  selectedMonth,
  initialAccountFilter = 'all',
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState(initialAccountFilter);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [monthOnly, setMonthOnly] = useState(false);

  useEffect(() => {
    setAccountFilter(initialAccountFilter);
  }, [initialAccountFilter]);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minPaise =
      minAmount !== '' && Number.isFinite(Number(minAmount))
        ? Math.round(Number(minAmount) * 100)
        : null;
    const maxPaise =
      maxAmount !== '' && Number.isFinite(Number(maxAmount))
        ? Math.round(Number(maxAmount) * 100)
        : null;

    return transactions.filter((tx) => {
      if (monthOnly && !tx.date.startsWith(selectedMonth)) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (accountFilter === 'none' && tx.account_id !== null) return false;
      if (accountFilter !== 'all' && accountFilter !== 'none' && tx.account_id !== accountFilter)
        return false;
      if (dateFrom && tx.date < dateFrom) return false;
      if (dateTo && tx.date > dateTo) return false;
      if (minPaise !== null && tx.amount_paise < minPaise) return false;
      if (maxPaise !== null && tx.amount_paise > maxPaise) return false;

      if (q) {
        const accName = tx.account_id ? accountMap.get(tx.account_id)?.name.toLowerCase() || '' : '';
        const match =
          tx.note.toLowerCase().includes(q) ||
          tx.category.toLowerCase().includes(q) ||
          accName.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    transactions,
    search,
    typeFilter,
    categoryFilter,
    accountFilter,
    dateFrom,
    dateTo,
    minAmount,
    maxAmount,
    monthOnly,
    selectedMonth,
    accountMap,
  ]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amount_paise;
      else expense += tx.amount_paise;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const hasActiveFilters =
    search !== '' ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    accountFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    minAmount !== '' ||
    maxAmount !== '' ||
    monthOnly;

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setAccountFilter('all');
    setDateFrom('');
    setDateTo('');
    setMinAmount('');
    setMaxAmount('');
    setMonthOnly(false);
  };

  const getExportRangeMeta = () => {
    if (monthOnly) {
      return {
        title: formatMonthLabel(selectedMonth),
        file: selectedMonth,
      };
    }
    if (dateFrom || dateTo) {
      return {
        title: `${dateFrom || 'Start'} to ${dateTo || 'Today'}`,
        file: `${dateFrom || 'start'}_to_${dateTo || 'today'}`,
      };
    }
    return { title: 'All Recorded Transactions', file: 'all-transactions' };
  };

  const handleExportCSV = () => {
    const meta = getExportRangeMeta();
    exportTransactionsToCSV(filtered, accounts, meta.file);
  };

  const handleExportPDF = () => {
    const meta = getExportRangeMeta();
    exportTransactionsToPDF(filtered, accounts, meta.title, meta.file);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Transactions Ledger
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            {filtered.length} matching entries
            <span aria-hidden="true"> · </span>
            <span className="font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
              +{formatINR(totals.income)}
            </span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono text-rose-600 tabular-nums dark:text-rose-400">
              -{formatINR(totals.expense)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filtered.length === 0}
            className="glass-panel inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white disabled:opacity-50 dark:text-slate-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={filtered.length === 0}
            className="glass-panel inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white disabled:opacity-50 dark:text-slate-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={onAddTransaction}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Entry
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <label htmlFor="tx-search" className="sr-only">
              Search by note, category, or account
            </label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500/70 dark:text-indigo-300/70" />
            <input
              id="tx-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search note, category, or bank account..."
              className="glass-input min-h-[44px] w-full rounded-xl pl-10 pr-3.5 text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-type" className="sr-only">
              Type
            </label>
            <select
              id="filter-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'expense' | 'income')}
              className="glass-input min-h-[44px] w-full rounded-xl px-3 text-sm"
            >
              <option value="all" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">All Types</option>
              <option value="expense" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">Expenses</option>
              <option value="income" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">Income</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-category" className="sr-only">
              Category
            </label>
            <select
              id="filter-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="glass-input min-h-[44px] w-full rounded-xl px-3 text-sm"
            >
              <option value="all" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="filter-account" className="sr-only">
              Account
            </label>
            <select
              id="filter-account"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="glass-input min-h-[44px] w-full rounded-xl px-3 text-sm"
            >
              <option value="all" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">All Accounts</option>
              <option value="none" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">Unassigned</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="filter-date-from"
              className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              From Date
            </label>
            <input
              id="filter-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="glass-input min-h-[42px] w-full rounded-xl px-3 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="filter-date-to"
              className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              To Date
            </label>
            <input
              id="filter-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="glass-input min-h-[42px] w-full rounded-xl px-3 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="filter-min-amt"
              className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Min Amount (₹)
            </label>
            <input
              id="filter-min-amt"
              type="number"
              min="0"
              step="1"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              placeholder="0"
              className="glass-input min-h-[42px] w-full rounded-xl px-3 font-mono text-xs tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="filter-max-amt"
              className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Max Amount (₹)
            </label>
            <input
              id="filter-max-amt"
              type="number"
              min="0"
              step="1"
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              placeholder="Any"
              className="glass-input min-h-[42px] w-full rounded-xl px-3 font-mono text-xs tabular-nums"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setMonthOnly((v) => !v)}
              className={`min-h-[42px] flex-1 rounded-xl border px-3 text-xs font-semibold transition-all whitespace-nowrap ${
                monthOnly
                  ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                  : 'border-indigo-200/75 bg-white/60 text-slate-700 hover:bg-white dark:border-white/12 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
              }`}
            >
              {monthOnly ? `Month: ${selectedMonth}` : 'Only Selected Month'}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                aria-label="Reset filters"
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-indigo-200/75 bg-white/60 text-slate-600 hover:bg-white dark:border-white/12 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results List */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {transactions.length === 0
                ? 'No transactions recorded yet.'
                : 'No transactions match your search or filters.'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {transactions.length === 0
                ? 'Start by adding your first expense or income entry.'
                : 'Try clearing some filters or widening the date range.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-indigo-950/6 dark:divide-white/8">
            {filtered.map((tx) => {
              const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-indigo-500/5 sm:px-5 dark:hover:bg-white/5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        tx.type === 'income'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                          : 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300'
                      }`}
                    >
                      {tx.type === 'income' ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                        {tx.note || tx.category}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {tx.category}
                        <span aria-hidden="true"> · </span>
                        {acc ? acc.name : 'No account'}
                        <span aria-hidden="true"> · </span>
                        {formatDisplayDate(tx.date)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        tx.type === 'income'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatINR(tx.amount_paise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      aria-label={`Edit ${tx.note || tx.category}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTransaction(tx)}
                      aria-label={`Delete ${tx.note || tx.category}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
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
    </div>
  );
};
