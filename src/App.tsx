import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  CalendarClock,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Sun,
  Target,
  Users,
  X,
} from 'lucide-react';
import { AccountsView } from './components/AccountsView';
import { AuthScreen } from './components/AuthScreen';
import { BudgetsView } from './components/BudgetsView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { FriendsView } from './components/FriendsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OverviewView } from './components/OverviewView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RecurringView } from './components/RecurringView';
import { TransactionModal } from './components/TransactionModal';
import { TransactionsView } from './components/TransactionsView';
import { useTheme } from './hooks/useTheme';
import { api } from './services/api';
import { supabase } from './services/supabase';
import type {
  Account,
  Budget,
  Category,
  Friend,
  FriendEntry,
  RecurringRule,
  Transaction,
  User,
} from './types/finance';
import { getCurrentMonthYM } from './utils/format';

type TabKey = 'overview' | 'transactions' | 'accounts' | 'friends' | 'budgets' | 'recurring';

type DeleteTarget =
  | { kind: 'transaction'; item: Transaction }
  | { kind: 'account'; item: Account }
  | { kind: 'budget'; item: Budget }
  | { kind: 'friend'; item: Friend }
  | { kind: 'friend_entry'; item: FriendEntry }
  | { kind: 'recurring'; item: RecurringRule };

const NAV_ITEMS: Array<{
  key: TabKey;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  desc: string;
  tileClass: string;
}> = [
  {
    key: 'overview',
    label: 'Overview',
    mobileLabel: 'Home',
    icon: LayoutDashboard,
    desc: 'Bank cards & monthly cashflow',
    tileClass: 'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300',
  },
  {
    key: 'transactions',
    label: 'Transactions',
    mobileLabel: 'Ledger',
    icon: ListOrdered,
    desc: 'Search, filter & CSV/PDF export',
    tileClass: 'bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300',
  },
  {
    key: 'accounts',
    label: 'Accounts',
    mobileLabel: 'Banks',
    icon: Landmark,
    desc: 'Banks, UPI wallets & cash',
    tileClass: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300',
  },
  {
    key: 'friends',
    label: 'Friends',
    mobileLabel: 'Friends',
    icon: Users,
    desc: 'Split bills, IOUs & held savings',
    tileClass: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300',
  },
  {
    key: 'budgets',
    label: 'Budgets',
    mobileLabel: 'Budgets',
    icon: Target,
    desc: 'Monthly limits & 80% alerts',
    tileClass: 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300',
  },
  {
    key: 'recurring',
    label: 'Recurring',
    mobileLabel: 'Auto',
    icon: CalendarClock,
    desc: 'Auto-logged monthly bills',
    tileClass: 'bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-300',
  },
];

const MORE_TABS: TabKey[] = ['friends', 'budgets', 'recurring'];

export default function App() {
  const prefersReducedMotion = useReducedMotion();
  const { preference, cycleTheme } = useTheme();

  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthYM);
  const [txAccountFilter, setTxAccountFilter] = useState<string>('all');

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendEntries, setFriendEntries] = useState<FriendEntry[]>([]);
  const [recurring, setRecurring] = useState<RecurringRule[]>([]);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const data = await api.bootstrap();
      setAccounts(data.accounts);
      setCategories(data.categories);
      setTransactions(data.transactions);
      setBudgets(data.budgets);
      setFriends(data.friends);
      setFriendEntries(data.friendEntries);
      setRecurring(data.recurring);
      if (data.autoGeneratedCount > 0) {
        showNotice(
          `Logged ${data.autoGeneratedCount} due recurring ${
            data.autoGeneratedCount === 1 ? 'expense' : 'expenses'
          }.`
        );
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not load your data.');
    } finally {
      setLoadingData(false);
    }
  }, [showNotice]);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });

    if (supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        if (!session?.user) {
          setUser(null);
        } else {
          const u = session.user;
          const metaName =
            typeof u.user_metadata?.name === 'string' && u.user_metadata.name.trim()
              ? u.user_metadata.name.trim()
              : u.email?.split('@')[0] || 'User';
          setUser({ id: u.id, email: u.email || '', name: metaName });
        }
      });
      return () => {
        active = false;
        listener.subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      loadBootstrap();
    }
  }, [user, loadBootstrap]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setAccounts([]);
    setCategories([]);
    setTransactions([]);
    setBudgets([]);
    setFriends([]);
    setFriendEntries([]);
    setRecurring([]);
  };

  const switchTab = (tab: TabKey) => {
    if (tab === 'transactions') setTxAccountFilter('all');
    setActiveTab(tab);
    setMoreSheetOpen(false);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      switch (deleteTarget.kind) {
        case 'transaction':
          await api.deleteTransaction(deleteTarget.item.id);
          setTransactions((prev) => prev.filter((t) => t.id !== deleteTarget.item.id));
          break;
        case 'account':
          await api.deleteAccount(deleteTarget.item.id);
          setAccounts((prev) => prev.filter((a) => a.id !== deleteTarget.item.id));
          setTransactions((prev) =>
            prev.map((t) => (t.account_id === deleteTarget.item.id ? { ...t, account_id: null } : t))
          );
          setRecurring((prev) =>
            prev.map((r) => (r.account_id === deleteTarget.item.id ? { ...r, account_id: null } : r))
          );
          break;
        case 'budget':
          await api.deleteBudget(deleteTarget.item.id);
          setBudgets((prev) => prev.filter((b) => b.id !== deleteTarget.item.id));
          break;
        case 'friend':
          await api.deleteFriend(deleteTarget.item.id);
          setFriends((prev) => prev.filter((f) => f.id !== deleteTarget.item.id));
          setFriendEntries((prev) => prev.filter((e) => e.friend_id !== deleteTarget.item.id));
          break;
        case 'friend_entry':
          await api.deleteFriendEntry(deleteTarget.item.id);
          setFriendEntries((prev) => prev.filter((e) => e.id !== deleteTarget.item.id));
          break;
        case 'recurring':
          await api.deleteRecurring(deleteTarget.item.id);
          setRecurring((prev) => prev.filter((r) => r.id !== deleteTarget.item.id));
          break;
      }
      setDeleteTarget(null);
      showNotice('Item deleted.');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Delete failed.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const getDeleteMeta = (target: DeleteTarget | null) => {
    if (!target) return { title: '', message: '' };
    switch (target.kind) {
      case 'transaction':
        return {
          title: 'Delete Transaction?',
          message: `Remove "${target.item.note || target.item.category}" from your ledger? This updates the linked account balance.`,
        };
      case 'account':
        return {
          title: 'Delete Bank Account?',
          message: `Delete "${target.item.name}"? Existing transactions will stay in your ledger without an account tag.`,
        };
      case 'budget':
        return {
          title: 'Delete Monthly Budget?',
          message: `Remove the monthly budget limit for ${target.item.category}?`,
        };
      case 'friend':
        return {
          title: 'Delete Friend?',
          message: `Remove "${target.item.name}" and all of their owed/savings history entries?`,
        };
      case 'friend_entry':
        return {
          title: 'Delete Friend Entry?',
          message: 'Remove this entry and recalculate the net balance with this friend?',
        };
      case 'recurring':
        return {
          title: 'Delete Recurring Rule?',
          message: `Stop automatic monthly logging for "${target.item.note || target.item.category}"? Past transactions stay untouched.`,
        };
    }
  };

  const ThemeIcon = preference === 'dark' ? Moon : preference === 'light' ? Sun : Monitor;
  const themeLabel =
    preference === 'dark' ? 'Dark' : preference === 'light' ? 'Light' : 'System';

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f2f5fc] dark:bg-[#060918]">
        <div className="glass-panel rounded-2xl px-5 py-3 text-sm font-medium text-slate-600 dark:text-slate-300">
          Loading RupeeLedger...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen onSuccess={(loggedInUser) => setUser(loggedInUser)} />
        <OfflineIndicator />
      </>
    );
  }

  const deleteMeta = getDeleteMeta(deleteTarget);
  const isMoreActive = MORE_TABS.includes(activeTab);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#f2f5fc] text-slate-900 dark:bg-[#060918] dark:text-slate-100">
      {/* Ambient Royal Indigo & Emerald Mesh Blobs */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-28 h-[420px] w-[420px] rounded-full bg-indigo-500/20 blur-3xl dark:bg-indigo-600/25" />
        <div className="absolute right-[-80px] top-1/4 h-[380px] w-[380px] rounded-full bg-emerald-400/18 blur-3xl dark:bg-emerald-500/18" />
        <div className="absolute bottom-[-100px] left-1/3 h-[380px] w-[380px] rounded-full bg-violet-400/15 blur-3xl dark:bg-violet-600/20" />
      </div>

      <div className="relative z-10 flex min-h-screen">
        {/* Desktop Floating Glass Sidebar Rail */}
        <aside className="hidden w-68 shrink-0 p-4 lg:block">
          <div className="glass-panel sticky top-4 flex h-[calc(100vh-2rem)] flex-col justify-between rounded-3xl p-4">
            <div>
              <div className="flex items-center gap-3 px-2 pt-1">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-emerald-500 text-white shadow-md shadow-indigo-500/25">
                  <IndianRupee className="h-5 w-5" />
                </div>
                <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-white">
                  RupeeLedger
                </span>
              </div>

              <nav className="mt-7 space-y-1.5" aria-label="Primary navigation">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => switchTab(item.key)}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 text-sm font-semibold transition-all whitespace-nowrap ${
                        active
                          ? 'bg-gradient-to-r from-indigo-600 to-emerald-600 text-white shadow-md shadow-indigo-500/20'
                          : 'text-slate-600 hover:bg-indigo-500/8 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-3 border-t border-indigo-950/8 pt-4 dark:border-white/10">
              <div className="flex items-center gap-2.5 px-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 font-display text-xs font-bold text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200">
                  {(user.name || user.email || 'U').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cycleTheme}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl border border-indigo-200/70 bg-white/60 px-3 text-xs font-semibold text-slate-700 hover:bg-white dark:border-white/12 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 whitespace-nowrap"
                  title={`Theme: ${themeLabel}`}
                >
                  <ThemeIcon className="h-3.5 w-3.5" />
                  <span>{themeLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-indigo-200/70 bg-white/60 text-slate-600 hover:bg-white hover:text-slate-900 dark:border-white/12 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex min-w-0 flex-1 flex-col pb-28 lg:pb-10">
          {/* Top Floating Glass Bar */}
          <header className="pt-safe sticky top-0 z-30 px-4 pt-3 sm:px-6">
            <div className="glass-panel mx-auto flex h-13 max-w-6xl items-center justify-between gap-4 rounded-2xl px-4">
              <div className="flex items-center gap-2.5 lg:hidden">
                <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-500 text-white">
                  <IndianRupee className="h-3.5 w-3.5" />
                </div>
                <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-white">
                  RupeeLedger
                </span>
              </div>

              <div className="hidden text-sm font-semibold text-slate-700 lg:block dark:text-slate-200">
                {NAV_ITEMS.find((n) => n.key === activeTab)?.label}
              </div>

              <div className="flex items-center gap-2">
                <PWAInstallButton />

                <button
                  type="button"
                  onClick={cycleTheme}
                  aria-label={`Switch theme (currently ${themeLabel})`}
                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-indigo-200/70 bg-white/60 text-slate-700 hover:bg-white lg:hidden dark:border-white/12 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <ThemeIcon className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-indigo-200/70 bg-white/60 text-slate-700 hover:bg-white lg:hidden dark:border-white/12 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <LogOut className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingTx(null);
                    setTxModalOpen(true);
                  }}
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-3.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-opacity hover:opacity-95 lg:inline-flex whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Transaction</span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Viewport */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
            {notice && (
              <div
                role="status"
                className="glass-panel mb-5 rounded-2xl border-emerald-300/70 bg-emerald-50/80 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                {notice}
              </div>
            )}

            {dataError && (
              <div
                role="alert"
                className="glass-panel mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-rose-300/70 bg-rose-50/80 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <span>{dataError}</span>
                <button
                  type="button"
                  onClick={loadBootstrap}
                  className="font-semibold underline hover:no-underline"
                >
                  Retry
                </button>
              </div>
            )}

            {loadingData ? (
              <div className="space-y-4">
                <div className="flex gap-4 overflow-hidden">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="glass-panel h-48 w-80 shrink-0 animate-pulse rounded-3xl"
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="glass-panel h-28 animate-pulse rounded-2xl" />
                  ))}
                </div>
                <div className="glass-panel h-72 animate-pulse rounded-3xl" />
              </div>
            ) : (
              <motion.div
                key={activeTab}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
              >
                {activeTab === 'overview' && (
                  <OverviewView
                    selectedMonth={selectedMonth}
                    onChangeMonth={setSelectedMonth}
                    transactions={transactions}
                    accounts={accounts}
                    budgets={budgets}
                    onAddTransaction={() => {
                      setEditingTx(null);
                      setTxModalOpen(true);
                    }}
                    onEditTransaction={(tx) => {
                      setEditingTx(tx);
                      setTxModalOpen(true);
                    }}
                    onViewAllTransactions={() => {
                      setTxAccountFilter('all');
                      setActiveTab('transactions');
                    }}
                    onNavigateBudgets={() => setActiveTab('budgets')}
                    onNavigateAccounts={() => setActiveTab('accounts')}
                    onSelectAccount={(accountId) => {
                      setTxAccountFilter(accountId);
                      setActiveTab('transactions');
                    }}
                  />
                )}

                {activeTab === 'transactions' && (
                  <TransactionsView
                    transactions={transactions}
                    accounts={accounts}
                    categories={categories}
                    selectedMonth={selectedMonth}
                    initialAccountFilter={txAccountFilter}
                    onAddTransaction={() => {
                      setEditingTx(null);
                      setTxModalOpen(true);
                    }}
                    onEditTransaction={(tx) => {
                      setEditingTx(tx);
                      setTxModalOpen(true);
                    }}
                    onDeleteTransaction={(tx) => setDeleteTarget({ kind: 'transaction', item: tx })}
                  />
                )}

                {activeTab === 'accounts' && (
                  <AccountsView
                    accounts={accounts}
                    transactions={transactions}
                    onAccountSaved={(acc, isEdit) => {
                      setAccounts((prev) =>
                        isEdit ? prev.map((a) => (a.id === acc.id ? acc : a)) : [...prev, acc]
                      );
                      showNotice(isEdit ? 'Account updated.' : 'Account added.');
                    }}
                    onDeleteAccount={(acc) => setDeleteTarget({ kind: 'account', item: acc })}
                    onViewAccountTransactions={(accountId) => {
                      setTxAccountFilter(accountId);
                      setActiveTab('transactions');
                    }}
                  />
                )}

                {activeTab === 'friends' && (
                  <FriendsView
                    friends={friends}
                    friendEntries={friendEntries}
                    onFriendAdded={(friend) => {
                      setFriends((prev) =>
                        [...prev, friend].sort((a, b) => a.name.localeCompare(b.name))
                      );
                      showNotice(`${friend.name} added.`);
                    }}
                    onDeleteFriend={(friend) => setDeleteTarget({ kind: 'friend', item: friend })}
                    onEntryAdded={(entry) => {
                      setFriendEntries((prev) =>
                        [entry, ...prev].sort((a, b) => b.date.localeCompare(a.date))
                      );
                      showNotice('Friend entry recorded.');
                    }}
                    onDeleteEntry={(entry) =>
                      setDeleteTarget({ kind: 'friend_entry', item: entry })
                    }
                  />
                )}

                {activeTab === 'budgets' && (
                  <BudgetsView
                    budgets={budgets}
                    categories={categories}
                    transactions={transactions}
                    selectedMonth={selectedMonth}
                    onBudgetSaved={(budget) => {
                      setBudgets((prev) => {
                        const exists = prev.some((b) => b.id === budget.id);
                        return exists
                          ? prev.map((b) => (b.id === budget.id ? budget : b))
                          : [...prev, budget].sort((a, b) => a.category.localeCompare(b.category));
                      });
                      showNotice(`Budget saved for ${budget.category}.`);
                    }}
                    onDeleteBudget={(budget) => setDeleteTarget({ kind: 'budget', item: budget })}
                  />
                )}

                {activeTab === 'recurring' && (
                  <RecurringView
                    recurring={recurring}
                    categories={categories}
                    accounts={accounts}
                    onRuleSaved={(rule, isEdit, generatedCount) => {
                      setRecurring((prev) =>
                        isEdit ? prev.map((r) => (r.id === rule.id ? rule : r)) : [rule, ...prev]
                      );
                      if (generatedCount > 0) {
                        loadBootstrap();
                      } else {
                        showNotice(isEdit ? 'Recurring rule updated.' : 'Recurring rule added.');
                      }
                    }}
                    onDeleteRule={(rule) => setDeleteTarget({ kind: 'recurring', item: rule })}
                    onSyncNow={async () => {
                      const res = await api.syncRecurring();
                      if (res.generated > 0) {
                        await loadBootstrap();
                      } else {
                        showNotice('All recurring expenses are already up to date.');
                      }
                    }}
                  />
                )}
              </motion.div>
            )}
          </main>
        </div>
      </div>

      {/* Mobile "More" Frosted Sheet (Friends, Budgets, Recurring) */}
      {moreSheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-indigo-950/40 backdrop-blur-sm lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="More tools"
          onClick={() => setMoreSheetOpen(false)}
        >
          <div
            className="glass-panel mb-24 w-[calc(100%-1.5rem)] max-w-md rounded-3xl p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Planning &amp; Social
              </h3>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-indigo-500/10 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {NAV_ITEMS.filter((i) => MORE_TABS.includes(i.key)).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => switchTab(item.key)}
                    className={`flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-3.5 text-left transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-indigo-600 to-emerald-600 text-white'
                        : 'hover:bg-indigo-500/8 dark:hover:bg-white/8'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        active ? 'bg-white/20 text-white' : item.tileClass
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          active ? 'text-white' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.label}
                      </p>
                      <p
                        className={`truncate text-xs ${
                          active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom Dock with Centered Quick-Add FAB (Mobile & Tablet) */}
      <nav
        aria-label="Mobile navigation dock"
        className="pb-safe fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-md lg:hidden"
      >
        <div className="glass-dock grid h-[62px] grid-cols-5 items-center rounded-3xl px-2">
          {/* Tab 1: Home */}
          <button
            type="button"
            onClick={() => switchTab('overview')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors whitespace-nowrap ${
              activeTab === 'overview'
                ? 'text-indigo-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span className="text-[10px] font-semibold leading-none">Home</span>
          </button>

          {/* Tab 2: Ledger */}
          <button
            type="button"
            onClick={() => switchTab('transactions')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors whitespace-nowrap ${
              activeTab === 'transactions'
                ? 'text-indigo-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <ListOrdered className="h-5 w-5" />
            <span className="text-[10px] font-semibold leading-none">Ledger</span>
          </button>

          {/* Center Raised Quick-Add FAB */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                setEditingTx(null);
                setTxModalOpen(true);
              }}
              aria-label="Add Transaction"
              className="flex h-13 w-13 -translate-y-2.5 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-emerald-500 text-white shadow-[0_12px_26px_-6px_rgba(79,70,229,0.6)] ring-4 ring-[#f2f5fc] transition-transform active:scale-95 dark:ring-[#060918]"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          {/* Tab 4: Banks */}
          <button
            type="button"
            onClick={() => switchTab('accounts')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors whitespace-nowrap ${
              activeTab === 'accounts'
                ? 'text-indigo-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Landmark className="h-5 w-5" />
            <span className="text-[10px] font-semibold leading-none">Banks</span>
          </button>

          {/* Tab 5: More Sheet */}
          <button
            type="button"
            onClick={() => setMoreSheetOpen((v) => !v)}
            aria-expanded={moreSheetOpen}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors whitespace-nowrap ${
              isMoreActive || moreSheetOpen
                ? 'text-indigo-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            <span className="text-[10px] font-semibold leading-none">
              {isMoreActive ? NAV_ITEMS.find((i) => i.key === activeTab)?.mobileLabel : 'More'}
            </span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <TransactionModal
        open={txModalOpen}
        editing={editingTx}
        categories={categories}
        accounts={accounts}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        onSaved={(tx, isEdit) => {
          setTransactions((prev) => {
            const next = isEdit ? prev.map((t) => (t.id === tx.id ? tx : t)) : [tx, ...prev];
            return [...next].sort((a, b) => b.date.localeCompare(a.date));
          });
          showNotice(isEdit ? 'Transaction updated.' : 'Transaction added.');
        }}
        onCategoryAdded={(cat) => {
          setCategories((prev) => [...prev, cat]);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteMeta.title}
        message={deleteMeta.message}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <OfflineIndicator />
    </div>
  );
}
