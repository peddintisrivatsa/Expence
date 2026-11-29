import React, { useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Plus,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Account, Budget, Transaction } from '../types/finance';
import { getAccountVisual } from '../utils/accountStyles';
import {
  formatDisplayDate,
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  formatShortMonth,
  getLastNMonths,
} from '../utils/format';

interface OverviewViewProps {
  selectedMonth: string;
  onChangeMonth: (ym: string) => void;
  transactions: Transaction[];
  accounts: Account[];
  budgets: Budget[];
  onAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onViewAllTransactions: () => void;
  onNavigateBudgets: () => void;
  onNavigateAccounts: () => void;
  onSelectAccount: (accountId: string) => void;
}

const CHART_COLORS = [
  '#4f46e5',
  '#10b981',
  '#8b5cf6',
  '#f59e0b',
  '#f43f5e',
  '#0ea5e9',
  '#ec4899',
  '#14b8a6',
];

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  selectedMonth,
  onChangeMonth,
  transactions,
  accounts,
  budgets,
  onAddTransaction,
  onEditTransaction,
  onViewAllTransactions,
  onNavigateBudgets,
  onNavigateAccounts,
  onSelectAccount,
}) => {
  const [catChartType, setCatChartType] = useState<'donut' | 'bar'>('donut');
  const [trendChartType, setTrendChartType] = useState<'bar' | 'line'>('bar');
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const monthTransactions = useMemo(
    () => transactions.filter((tx) => tx.date.startsWith(selectedMonth)),
    [transactions, selectedMonth]
  );

  const summary = useMemo(() => {
    let incomePaise = 0;
    let expensePaise = 0;
    const byCategory = new Map<string, number>();

    for (const tx of monthTransactions) {
      if (tx.type === 'income') {
        incomePaise += tx.amount_paise;
      } else {
        expensePaise += tx.amount_paise;
        byCategory.set(tx.category, (byCategory.get(tx.category) || 0) + tx.amount_paise);
      }
    }

    const categoryData = Array.from(byCategory.entries())
      .map(([name, valuePaise]) => ({ name, valuePaise }))
      .sort((a, b) => b.valuePaise - a.valuePaise);

    const savingsRate =
      incomePaise > 0 ? Math.round(((incomePaise - expensePaise) / incomePaise) * 100) : null;

    const [y, m] = selectedMonth.split('-').map(Number);
    const now = new Date();
    const isCurrentMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
    const daysElapsed = isCurrentMonth
      ? Math.max(1, now.getDate())
      : new Date(y, m, 0).getDate();
    const dailyAvgPaise = Math.round(expensePaise / daysElapsed);

    return {
      incomePaise,
      expensePaise,
      netPaise: incomePaise - expensePaise,
      categoryData,
      byCategory,
      savingsRate,
      dailyAvgPaise,
      topCategory: categoryData[0] || null,
    };
  }, [monthTransactions, selectedMonth]);

  const perAccountBalances = useMemo(() => {
    const map = new Map<
      string,
      {
        account: Account;
        balancePaise: number;
        monthIncomePaise: number;
        monthExpensePaise: number;
        txCount: number;
      }
    >();
    for (const acc of accounts) {
      map.set(acc.id, {
        account: acc,
        balancePaise: acc.opening_balance_paise,
        monthIncomePaise: 0,
        monthExpensePaise: 0,
        txCount: 0,
      });
    }
    for (const tx of transactions) {
      if (!tx.account_id) continue;
      const entry = map.get(tx.account_id);
      if (!entry) continue;
      entry.txCount += 1;
      if (tx.type === 'income') {
        entry.balancePaise += tx.amount_paise;
        if (tx.date.startsWith(selectedMonth)) entry.monthIncomePaise += tx.amount_paise;
      } else {
        entry.balancePaise -= tx.amount_paise;
        if (tx.date.startsWith(selectedMonth)) entry.monthExpensePaise += tx.amount_paise;
      }
    }
    return Array.from(map.values());
  }, [accounts, transactions, selectedMonth]);

  const totalAccountsBalancePaise = useMemo(
    () => perAccountBalances.reduce((sum, item) => sum + item.balancePaise, 0),
    [perAccountBalances]
  );

  const positiveLiquidityPaise = useMemo(
    () =>
      perAccountBalances.reduce(
        (sum, item) => sum + (item.balancePaise > 0 ? item.balancePaise : 0),
        0
      ),
    [perAccountBalances]
  );

  const sixMonthData = useMemo(() => {
    const months = getLastNMonths(selectedMonth, 6);
    const totals = new Map<string, { expensePaise: number; incomePaise: number }>();
    for (const m of months) {
      totals.set(m, { expensePaise: 0, incomePaise: 0 });
    }
    for (const tx of transactions) {
      const ym = tx.date.slice(0, 7);
      const bucket = totals.get(ym);
      if (bucket) {
        if (tx.type === 'expense') bucket.expensePaise += tx.amount_paise;
        else bucket.incomePaise += tx.amount_paise;
      }
    }
    return months.map((m) => ({
      month: formatShortMonth(m),
      expensePaise: totals.get(m)?.expensePaise || 0,
      incomePaise: totals.get(m)?.incomePaise || 0,
    }));
  }, [selectedMonth, transactions]);

  const budgetAlerts = useMemo(() => {
    return budgets
      .map((b) => {
        const spent = summary.byCategory.get(b.category) || 0;
        const pct = b.monthly_amount_paise > 0 ? (spent / b.monthly_amount_paise) * 100 : 0;
        return { budget: b, spent, pct };
      })
      .filter((item) => item.pct >= 80)
      .sort((a, b) => b.pct - a.pct);
  }, [budgets, summary.byCategory]);

  const scrollCarousel = (dir: -1 | 1) => {
    if (!carouselRef.current) return;
    carouselRef.current.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      {/* Header & Month Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Monthly Overview
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            {formatMonthLabel(selectedMonth)}
            <span aria-hidden="true"> · </span>
            {monthTransactions.length}{' '}
            {monthTransactions.length === 1 ? 'transaction' : 'transactions'}
          </p>
        </div>

        <div className="glass-panel flex items-center rounded-2xl p-1">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(selectedMonth, -1))}
            aria-label="Previous month"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-indigo-500/10 hover:text-indigo-700 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="month"
            aria-label="Select month"
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) onChangeMonth(e.target.value);
            }}
            className="bg-transparent px-2 text-sm font-semibold text-slate-900 outline-none dark:text-white"
          />
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(selectedMonth, 1))}
            aria-label="Next month"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-indigo-500/10 hover:text-indigo-700 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Swipeable Bank Cards Carousel */}
      <section aria-label="Bank accounts carousel" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Bank Cards &amp; Total Liquidity
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Swipe cards or click any bank to filter transactions
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNavigateAccounts}
              className="text-xs font-semibold text-indigo-700 hover:underline dark:text-emerald-400 whitespace-nowrap"
            >
              Manage accounts
            </button>
            <div className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                onClick={() => scrollCarousel(-1)}
                aria-label="Scroll bank cards left"
                className="glass-panel flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:text-indigo-700 dark:text-slate-300 dark:hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel(1)}
                aria-label="Scroll bank cards right"
                className="glass-panel flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:text-indigo-700 dark:text-slate-300 dark:hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div
          ref={carouselRef}
          className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0"
        >
          {/* Card 0: All Accounts Total Hero Card */}
          <div className="relative flex min-h-[192px] w-[86%] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-3xl border border-white/30 bg-gradient-to-br from-indigo-600 via-violet-700 to-emerald-600 p-5 text-white shadow-[0_18px_38px_-12px_rgba(79,70,229,0.5)] sm:w-[340px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-emerald-300/30 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-12 -left-10 h-36 w-36 rounded-full bg-indigo-300/25 blur-2xl"
            />

            <div className="relative flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-indigo-100/85">
                  All Accounts Combined · {accounts.length}{' '}
                  {accounts.length === 1 ? 'account' : 'accounts'}
                </p>
                <p className="mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums">
                  {formatINR(totalAccountsBalancePaise)}
                </p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-md">
                <Wallet className="h-5 w-5 text-white" />
              </div>
            </div>

            <div className="relative flex items-end justify-between border-t border-white/20 pt-3.5 text-xs">
              <div>
                <p className="text-indigo-100/80">{formatShortMonth(selectedMonth)} Net</p>
                <p
                  className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                    summary.netPaise >= 0 ? 'text-emerald-200' : 'text-rose-200'
                  }`}
                >
                  {summary.netPaise >= 0 ? '+' : '-'}
                  {formatINR(Math.abs(summary.netPaise))}
                </p>
              </div>
              <div className="text-right">
                <p className="text-indigo-100/80">Savings Rate</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
                  {summary.savingsRate === null ? '—' : `${summary.savingsRate}%`}
                </p>
              </div>
            </div>
          </div>

          {/* Individual Bank Account Glass Cards */}
          {perAccountBalances.length === 0 ? (
            <button
              type="button"
              onClick={onNavigateAccounts}
              className="glass-panel flex min-h-[192px] w-[82%] shrink-0 snap-start flex-col items-center justify-center rounded-3xl border-dashed p-6 text-center transition-colors hover:border-indigo-400 sm:w-[310px]"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300">
                <Plus className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                Add Bank Account
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Track Savings, UPI Wallets, Cash &amp; Credit Cards separately
              </p>
            </button>
          ) : (
            perAccountBalances.map(
              ({ account, balancePaise, monthIncomePaise, monthExpensePaise, txCount }) => {
                const visual = getAccountVisual(account.type);
                const TypeIcon = visual.icon;
                const sharePct =
                  positiveLiquidityPaise > 0 && balancePaise > 0
                    ? Math.min(100, Math.round((balancePaise / positiveLiquidityPaise) * 100))
                    : 0;

                return (
                  <button
                    key={account.id}
                    type="button"
                    onClick={() => onSelectAccount(account.id)}
                    className={`group relative flex min-h-[192px] w-[82%] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-3xl border border-white/25 bg-gradient-to-br ${visual.cardGradientClass} p-5 text-left text-white shadow-lg transition-transform hover:-translate-y-0.5 sm:w-[320px]`}
                  >
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full ${visual.glowClass} blur-2xl`}
                    />

                    <div className="relative flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-base font-bold tracking-tight text-white">
                          {account.name}
                        </p>
                        <p className="mt-0.5 text-xs text-white/80">
                          {account.type}
                          <span aria-hidden="true"> · </span>
                          {txCount} {txCount === 1 ? 'entry' : 'entries'}
                        </p>
                      </div>
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-md">
                        <TypeIcon className="h-4 w-4 text-white" />
                      </div>
                    </div>

                    <div className="relative my-2">
                      <p
                        className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${
                          balancePaise >= 0 ? 'text-white' : 'text-rose-200'
                        }`}
                      >
                        {formatINR(balancePaise)}
                      </p>
                    </div>

                    <div className="relative space-y-2 border-t border-white/20 pt-3">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full rounded-full bg-white/90 transition-all"
                          style={{ width: `${sharePct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-white/85">
                        <span>
                          {formatShortMonth(selectedMonth)} · {sharePct}% share
                        </span>
                        <span className="font-mono tabular-nums">
                          +{formatINR(monthIncomePaise)} / -{formatINR(monthExpensePaise)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              }
            )
          )}
        </div>
      </section>

      {/* Colorful 4-Card Monthly Cashflow Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Monthly Income
            </p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatINR(summary.incomePaise)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {monthTransactions.filter((t) => t.type === 'income').length} inflow entries
            </p>
          </div>
        </div>

        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Monthly Expenses
            </p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:bg-rose-400/20 dark:text-rose-300">
              <TrendingDown className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="font-mono text-2xl font-semibold text-rose-600 tabular-nums dark:text-rose-400">
              {formatINR(summary.expensePaise)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {monthTransactions.filter((t) => t.type === 'expense').length} spend entries
            </p>
          </div>
        </div>

        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Monthly Net</p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300">
              <Sparkles className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <p
              className={`font-mono text-2xl font-semibold tabular-nums ${
                summary.netPaise >= 0
                  ? 'text-indigo-700 dark:text-indigo-300'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {summary.netPaise >= 0 ? '' : '-'}
              {formatINR(Math.abs(summary.netPaise))}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {summary.netPaise >= 0 ? 'Saved this month' : 'Spent over income'}
            </p>
          </div>
        </div>

        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Daily Avg Spend
            </p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300">
              <ArrowUpRight className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
              {formatINR(summary.dailyAvgPaise)}
            </p>
            <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
              {summary.topCategory ? `Top: ${summary.topCategory.name}` : 'No spend recorded'}
            </p>
          </div>
        </div>
      </div>

      {/* Budget Alert Banner */}
      {budgetAlerts.length > 0 && (
        <div className="glass-panel rounded-2xl border-amber-300/70 bg-amber-50/75 p-4 dark:border-amber-500/30 dark:bg-amber-950/35">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <p className="text-sm font-semibold">
                Budget Attention ({budgetAlerts.length}{' '}
                {budgetAlerts.length === 1 ? 'category' : 'categories'})
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateBudgets}
              className="text-xs font-semibold text-amber-900 underline-offset-2 hover:underline dark:text-amber-300"
            >
              Manage budgets
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-amber-800 dark:text-amber-300">
            {budgetAlerts.map((a) => (
              <span key={a.budget.id} className="tabular-nums">
                {a.budget.category}: {Math.round(a.pct)}% used ({formatINR(a.spent)} /{' '}
                {formatINR(a.budget.monthly_amount_paise)})
                {a.pct > 100 ? ' — Over budget' : ' — Warning'}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Spending by Category */}
        <section className="glass-panel rounded-3xl p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Spending by Category
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatMonthLabel(selectedMonth)}
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-indigo-950/5 p-1 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setCatChartType('donut')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  catChartType === 'donut'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-indigo-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Donut
              </button>
              <button
                type="button"
                onClick={() => setCatChartType('bar')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  catChartType === 'bar'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-indigo-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Bar
              </button>
            </div>
          </div>

          {summary.categoryData.length === 0 ? (
            <div className="flex h-[240px] flex-col items-center justify-center text-center">
              <Landmark className="h-7 w-7 text-indigo-400" />
              <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                No expenses recorded for this month yet.
              </p>
              <button
                type="button"
                onClick={onAddTransaction}
                className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:opacity-95"
              >
                <Plus className="h-4 w-4" />
                Log First Expense
              </button>
            </div>
          ) : catChartType === 'donut' ? (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.categoryData}
                      dataKey="valuePaise"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {summary.categoryData.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => formatINR(Number(value || 0))}
                      contentStyle={{
                        borderRadius: '14px',
                        border: '1px solid rgba(99, 102, 241, 0.25)',
                        backgroundColor: 'rgba(15, 23, 42, 0.92)',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#f8fafc' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2.5">
                {summary.categoryData.slice(0, 6).map((cat, idx) => {
                  const share =
                    summary.expensePaise > 0
                      ? Math.round((cat.valuePaise / summary.expensePaise) * 100)
                      : 0;
                  return (
                    <div
                      key={cat.name}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {cat.name}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-slate-900 tabular-nums dark:text-white">
                        {formatINR(cat.valuePaise)} · {share}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.categoryData.slice(0, 8)}
                  margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatINRCompact(Number(v || 0))}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={68}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatINR(Number(value || 0)), 'Spent']}
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid rgba(99, 102, 241, 0.25)',
                      backgroundColor: 'rgba(15, 23, 42, 0.92)',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#f8fafc' }}
                  />
                  <Bar dataKey="valuePaise" radius={[8, 8, 0, 0]} maxBarSize={40}>
                    {summary.categoryData.slice(0, 8).map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={CHART_COLORS[idx % CHART_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Last 6 Months Cashflow */}
        <section className="glass-panel rounded-3xl p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Last 6 Months Cashflow
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Income vs spending ending {formatShortMonth(selectedMonth)}
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-indigo-950/5 p-1 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setTrendChartType('bar')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  trendChartType === 'bar'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-indigo-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Bar
              </button>
              <button
                type="button"
                onClick={() => setTrendChartType('line')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  trendChartType === 'line'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-indigo-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Area
              </button>
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {trendChartType === 'bar' ? (
                <BarChart data={sixMonthData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatINRCompact(Number(v || 0))}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={68}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatINR(Number(value || 0)),
                      name === 'incomePaise' ? 'Income' : 'Expenses',
                    ]}
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid rgba(99, 102, 241, 0.25)',
                      backgroundColor: 'rgba(15, 23, 42, 0.92)',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#f8fafc' }}
                  />
                  <Bar
                    dataKey="incomePaise"
                    name="incomePaise"
                    fill="#10b981"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="expensePaise"
                    name="expensePaise"
                    fill="#4f46e5"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              ) : (
                <AreaChart data={sixMonthData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="indigoExpenseFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="emeraldIncomeFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatINRCompact(Number(v || 0))}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={68}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatINR(Number(value || 0)),
                      name === 'incomePaise' ? 'Income' : 'Expenses',
                    ]}
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid rgba(99, 102, 241, 0.25)',
                      backgroundColor: 'rgba(15, 23, 42, 0.92)',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#f8fafc' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="incomePaise"
                    name="incomePaise"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#emeraldIncomeFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="expensePaise"
                    name="expensePaise"
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#indigoExpenseFill)"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Recent Transactions */}
      <section className="glass-panel overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-indigo-950/8 px-5 py-4 dark:border-white/10">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Transactions in {formatMonthLabel(selectedMonth)}
          </h3>
          <button
            type="button"
            onClick={onViewAllTransactions}
            className="text-xs font-semibold text-indigo-700 hover:underline dark:text-emerald-400 whitespace-nowrap"
          >
            Search &amp; Export All
          </button>
        </div>

        {monthTransactions.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No transactions in {formatMonthLabel(selectedMonth)}.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-indigo-950/6 dark:divide-white/8">
            {monthTransactions.slice(0, 8).map((tx) => {
              const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onEditTransaction(tx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-indigo-500/5 dark:hover:bg-white/5"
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
                  <span
                    className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                      tx.type === 'income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {formatINR(tx.amount_paise)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
