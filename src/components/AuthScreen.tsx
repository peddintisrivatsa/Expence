import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  IndianRupee,
  Landmark,
  Lock,
  Mail,
  PieChart,
  Smartphone,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import type { User } from '../types/finance';

interface AuthScreenProps {
  onSuccess: (user: User) => void;
}

const HIGHLIGHTS = [
  {
    icon: Landmark,
    title: 'Swipeable Bank Cards',
    desc: 'Inspect live balances per bank, UPI wallet, cash, and credit card.',
    tileClass: 'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300',
  },
  {
    icon: Users,
    title: 'Friends & Held Savings',
    desc: 'Settle split bills, IOUs, and savings held on behalf of friends.',
    tileClass: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300',
  },
  {
    icon: PieChart,
    title: 'Colorful Insights & Budgets',
    desc: 'Category budgets with 80% alerts plus automatic recurring bill sync.',
    tileClass: 'bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-300',
  },
  {
    icon: Smartphone,
    title: 'Android App & Web Sync',
    desc: 'Installable on Android and synced across devices in real time.',
    tileClass: 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300',
  },
];

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const prefersReducedMotion = useReducedMotion();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [configWarning, setConfigWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (api.isSupabaseMode) return;
    let mounted = true;
    api.checkAuthBackend().then((res) => {
      if (mounted && !res.ok && res.reason) {
        setConfigWarning(res.reason);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await api.login(trimmedEmail, password)
          : await api.register(trimmedEmail, password, name.trim());
      if (result.confirmationRequired) {
        setInfo(result.message || 'Check your email to confirm your account, then sign in.');
        setMode('login');
      } else if (result.user) {
        onSuccess(result.user);
      } else {
        setError('Sign-in did not return a user session. Please check your configuration.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f2f5fc] px-4 py-10 sm:px-6 dark:bg-[#060918]">
      {/* Colorful Ambient Glass Blobs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-500/25 blur-3xl dark:bg-indigo-600/30"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-24 -right-24 h-96 w-96 rounded-full bg-emerald-400/25 blur-3xl dark:bg-emerald-500/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-violet-400/15 blur-3xl dark:bg-violet-600/20"
      />

      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="relative z-10 mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12"
      >
        {/* Left Editorial Showcase (Desktop) */}
        <div className="hidden space-y-6 lg:col-span-6 lg:block">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-emerald-500 text-white shadow-lg shadow-indigo-500/25">
              <IndianRupee className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                RupeeLedger
              </h1>
              <p className="text-xs font-semibold text-indigo-700 dark:text-emerald-400">
                Personal Finance &amp; Cashflow Studio
              </p>
            </div>
          </div>

          <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
            Every rupee in sharp focus across all your bank accounts.
          </h2>

          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Built for Indian Rupees with exact paise accuracy, colorful swipeable bank cards,
            friend settlements, and instant CSV/PDF statements.
          </p>

          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="glass-panel rounded-2xl p-4">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${item.tileClass}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Auth Glass Card */}
        <div className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="mb-7 text-center lg:hidden">
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-emerald-500 text-white shadow-lg shadow-indigo-500/25">
              <IndianRupee className="h-6 w-6" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              RupeeLedger
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Synced across Android &amp; desktop
            </p>
          </div>

          <div className="glass-panel rounded-3xl p-6 sm:p-8">
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-indigo-950/5 p-1 dark:bg-white/5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Your Name
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500/70 dark:text-indigo-300/70" />
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Aarav"
                      autoComplete="name"
                      className="glass-input min-h-[44px] w-full rounded-xl pl-10 pr-3.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500/70 dark:text-indigo-300/70" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="glass-input min-h-[44px] w-full rounded-xl pl-10 pr-3.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500/70 dark:text-indigo-300/70" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="glass-input min-h-[44px] w-full rounded-xl pl-10 pr-3.5 text-sm"
                  />
                </div>
              </div>

              {configWarning && !error && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300/60 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-400/30 dark:text-amber-200"
                >
                  {configWarning}
                </div>
              )}

              {info && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-300/60 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-200"
                >
                  {info}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-400/30 dark:text-rose-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-600 to-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                <span>
                  {loading
                    ? mode === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                </span>
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-5 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Sign in with the same email and password on your Android phone and PC to keep all
              accounts, budgets, and friend ledgers synced.
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
