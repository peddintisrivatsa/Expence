import type {
  Account,
  AccountType,
  BootstrapData,
  Budget,
  Category,
  Friend,
  FriendEntry,
  FriendEntryKind,
  RecurringRule,
  Transaction,
  TransactionType,
  User,
} from '../types/finance';
import { isSupabaseConfigured, supabase } from './supabase';

const PRESET_CATEGORIES = [
  'Food',
  'Transport',
  'Rent',
  'Bills',
  'Shopping',
  'Health',
  'Entertainment',
  'Education',
  'Subscriptions',
  'Other',
];

// Session token kept strictly in JS memory for Express fallback mode
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

function rupeesToPaise(val: number | string | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const str = String(val).trim();
  if (!str) return 0;
  if (/^-?\d+(\.\d{1,2})?$/.test(str)) {
    const neg = str.startsWith('-');
    const unsigned = neg ? str.slice(1) : str;
    const [whole, frac = ''] = unsigned.split('.');
    const abs = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
    return neg ? -abs : abs;
  }
  const num = Number(str);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

function inputToDecimalString(val: string): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0.00';
  return num.toFixed(2);
}

function formatSupabaseError(err: { message?: string; code?: string } | null): Error {
  const msg = err?.message || 'Database request failed.';
  if (
    err?.code === '42P01' ||
    err?.code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  ) {
    return new Error(
      'Database tables are not created yet. Open Supabase SQL Editor and run the contents of supabase/schema.sql.'
    );
  }
  if (err?.code === '42501' || msg.toLowerCase().includes('permission denied')) {
    return new Error(
      'Database permission denied. Re-run the updated supabase/schema.sql (including the GRANT statements at the bottom) in Supabase SQL Editor, then click Retry.'
    );
  }
  return new Error(msg);
}

async function getSupabaseUser(): Promise<User> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new Error('Please sign in to continue.');
  }
  const metaName =
    typeof data.user.user_metadata?.name === 'string' && data.user.user_metadata.name.trim()
      ? data.user.user_metadata.name.trim()
      : data.user.email?.split('@')[0] || 'User';

  return {
    id: data.user.id,
    email: data.user.email || '',
    name: metaName,
  };
}

function nextMonthYM(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (m === 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

function getTodayParts(): { yearMonth: string; day: number } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return { yearMonth: `${y}-${m}`, day: now.getDate() };
}

async function syncRecurringSupabase(
  userId: string,
  rulesInput?: Array<{
    id: string;
    amount: number | string;
    category: string;
    account_id: string | null;
    day_of_month: number;
    note: string;
    last_generated_month: string | null;
  }>
): Promise<number> {
  if (!supabase) return 0;

  let rules = rulesInput;
  if (!rules) {
    const { data, error } = await supabase
      .from('recurring')
      .select('id, amount, category, account_id, day_of_month, note, last_generated_month')
      .eq('user_id', userId);
    if (error) throw formatSupabaseError(error);
    rules = data || [];
  }

  if (rules.length === 0) return 0;

  const { data: existingRecurringTx, error: txErr } = await supabase
    .from('transactions')
    .select('recurring_id, date')
    .eq('user_id', userId)
    .not('recurring_id', 'is', null);
  if (txErr) throw formatSupabaseError(txErr);

  const existingKeys = new Set(
    (existingRecurringTx || []).map((t) => `${t.recurring_id}:${String(t.date).slice(0, 7)}`)
  );

  const { yearMonth: currentYM, day: currentDay } = getTodayParts();
  let generatedCount = 0;

  for (const rule of rules) {
    let cursorYM = rule.last_generated_month ? nextMonthYM(rule.last_generated_month) : currentYM;
    let latestGenerated: string | null = rule.last_generated_month;
    let safety = 0;
    const toInsert: Array<{
      user_id: string;
      type: 'expense';
      amount: string;
      category: string;
      account_id: string | null;
      date: string;
      note: string;
      recurring_id: string;
    }> = [];

    while (cursorYM <= currentYM && safety < 60) {
      safety += 1;
      const isDue = cursorYM < currentYM || (cursorYM === currentYM && currentDay >= rule.day_of_month);
      if (!isDue) break;

      const key = `${rule.id}:${cursorYM}`;
      if (!existingKeys.has(key)) {
        const txDate = `${cursorYM}-${String(rule.day_of_month).padStart(2, '0')}`;
        const txNote = rule.note ? `${rule.note} (Recurring)` : 'Recurring expense';
        toInsert.push({
          user_id: userId,
          type: 'expense',
          amount: Number(rule.amount).toFixed(2),
          category: rule.category,
          account_id: rule.account_id,
          date: txDate,
          note: txNote,
          recurring_id: rule.id,
        });
        existingKeys.add(key);
      }

      latestGenerated = cursorYM;
      cursorYM = nextMonthYM(cursorYM);
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase.from('transactions').insert(toInsert);
      if (insErr) throw formatSupabaseError(insErr);
      generatedCount += toInsert.length;
    }

    if (latestGenerated && latestGenerated !== rule.last_generated_month) {
      const { error: updErr } = await supabase
        .from('recurring')
        .update({ last_generated_month: latestGenerated })
        .eq('id', rule.id)
        .eq('user_id', userId);
      if (updErr) throw formatSupabaseError(updErr);
    }
  }

  return generatedCount;
}

const MISSING_VERCEL_CONFIG_MSG =
  'Authentication backend is not configured on this static deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel → Project Settings → Environment Variables, then Redeploy.';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'RupeeLedger',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : null;

  if (!isJson) {
    throw new Error(MISSING_VERCEL_CONFIG_MSG);
  }

  if (!res.ok) {
    if (res.status === 404 && path.startsWith('/api/')) {
      throw new Error(MISSING_VERCEL_CONFIG_MSG);
    }
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return (data ?? {}) as T;
}

export interface AuthResult {
  user: User | null;
  confirmationRequired?: boolean;
  message?: string;
}

export const api = {
  isSupabaseMode: isSupabaseConfigured,

  async checkAuthBackend(): Promise<{ ok: boolean; reason?: string }> {
    if (supabase) {
      return { ok: true };
    }
    try {
      const res = await fetch('/api/auth/me', {
        headers: { 'X-Requested-With': 'RupeeLedger' },
        credentials: 'include',
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return { ok: false, reason: MISSING_VERCEL_CONFIG_MSG };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: MISSING_VERCEL_CONFIG_MSG };
    }
  },

  // Auth
  async register(email: string, password: string, name: string): Promise<AuthResult> {
    if (supabase) {
      const displayName = name || email.split('@')[0] || 'User';
      const emailRedirectTo =
        typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
          ? window.location.origin
          : undefined;

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { name: displayName },
          ...(emailRedirectTo ? { emailRedirectTo } : {}),
        },
      });
      if (error) throw new Error(error.message);

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('An account with this email already exists. Please switch to Sign In.');
      }

      if (!data.session) {
        return {
          user: null,
          confirmationRequired: true,
          message:
            'Account created! Please check your email to confirm your address before signing in.',
        };
      }

      if (!data.user) {
        throw new Error('Account creation did not return a user session. Please try signing in.');
      }

      return {
        user: {
          id: data.user.id,
          email: data.user.email || email,
          name: displayName,
        },
      };
    }

    const res = await request<{ user?: User; token?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    });
    if (!res?.user) {
      throw new Error(MISSING_VERCEL_CONFIG_MSG);
    }
    setAuthToken(res.token || null);
    return { user: res.user };
  },

  async login(email: string, password: string): Promise<AuthResult> {
    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
      const u = data.user;
      if (!u) {
        throw new Error('Sign-in did not return a user session. Please try again.');
      }
      const metaName =
        typeof u.user_metadata?.name === 'string' && u.user_metadata.name.trim()
          ? u.user_metadata.name.trim()
          : u.email?.split('@')[0] || 'User';
      return {
        user: {
          id: u.id,
          email: u.email || email,
          name: metaName,
        },
      };
    }

    const res = await request<{ user?: User; token?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (!res?.user) {
      throw new Error(MISSING_VERCEL_CONFIG_MSG);
    }
    setAuthToken(res.token || null);
    return { user: res.user };
  },

  async logout(): Promise<void> {
    if (supabase) {
      await supabase.auth.signOut();
      return;
    }
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
    }
  },

  async me(): Promise<{ user: User }> {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        throw new Error('Not signed in');
      }
      const user = await getSupabaseUser();
      return { user };
    }
    return request<{ user: User }>('/api/auth/me');
  },

  // Bootstrap
  async bootstrap(): Promise<BootstrapData> {
    if (supabase) {
      const user = await getSupabaseUser();

      // Ensure preset categories exist for this user
      const { data: existingCats, error: catCheckErr } = await supabase
        .from('categories')
        .select('id, name, is_preset, created_at')
        .eq('user_id', user.id);
      if (catCheckErr) throw formatSupabaseError(catCheckErr);

      const existingNames = new Set((existingCats || []).map((c) => c.name));
      const missingPresets = PRESET_CATEGORIES.filter((name) => !existingNames.has(name));
      if (missingPresets.length > 0) {
        const { error: seedErr } = await supabase.from('categories').upsert(
          missingPresets.map((name) => ({
            user_id: user.id,
            name,
            is_preset: true,
          })),
          { onConflict: 'user_id,name', ignoreDuplicates: true }
        );
        if (seedErr) throw formatSupabaseError(seedErr);
      }

      // Run recurring catch-up first
      const { data: recRows, error: recErr } = await supabase
        .from('recurring')
        .select('id, amount, category, account_id, day_of_month, note, last_generated_month, created_at')
        .eq('user_id', user.id)
        .order('day_of_month', { ascending: true });
      if (recErr) throw formatSupabaseError(recErr);

      const autoGeneratedCount = await syncRecurringSupabase(user.id, recRows || []);

      const [accRes, catRes, txRes, budRes, friRes, feRes, recFinalRes] = await Promise.all([
        supabase
          .from('accounts')
          .select('id, name, type, opening_balance, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('categories')
          .select('id, name, is_preset, created_at')
          .eq('user_id', user.id)
          .order('is_preset', { ascending: false })
          .order('name', { ascending: true }),
        supabase
          .from('transactions')
          .select('id, type, amount, category, account_id, date, note, recurring_id, created_at')
          .eq('user_id', user.id)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('budgets')
          .select('id, category, monthly_amount, created_at')
          .eq('user_id', user.id)
          .order('category', { ascending: true }),
        supabase
          .from('friends')
          .select('id, name, created_at')
          .eq('user_id', user.id)
          .order('name', { ascending: true }),
        supabase
          .from('friend_entries')
          .select('id, friend_id, kind, amount, date, note, created_at')
          .order('date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('recurring')
          .select('id, amount, category, account_id, day_of_month, note, last_generated_month, created_at')
          .eq('user_id', user.id)
          .order('day_of_month', { ascending: true }),
      ]);

      for (const r of [accRes, catRes, txRes, budRes, friRes, feRes, recFinalRes]) {
        if (r.error) throw formatSupabaseError(r.error);
      }

      return {
        accounts: (accRes.data || []).map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type as AccountType,
          opening_balance_paise: rupeesToPaise(a.opening_balance),
          created_at: a.created_at,
        })),
        categories: (catRes.data || []).map((c) => ({
          id: c.id,
          name: c.name,
          is_preset: c.is_preset ? 1 : 0,
          created_at: c.created_at,
        })),
        transactions: (txRes.data || []).map((t) => ({
          id: t.id,
          type: t.type as TransactionType,
          amount_paise: rupeesToPaise(t.amount),
          category: t.category,
          account_id: t.account_id,
          date: t.date,
          note: t.note || '',
          recurring_id: t.recurring_id,
          created_at: t.created_at,
        })),
        budgets: (budRes.data || []).map((b) => ({
          id: b.id,
          category: b.category,
          monthly_amount_paise: rupeesToPaise(b.monthly_amount),
          created_at: b.created_at,
        })),
        friends: (friRes.data || []).map((f) => ({
          id: f.id,
          name: f.name,
          created_at: f.created_at,
        })),
        friendEntries: (feRes.data || []).map((e) => ({
          id: e.id,
          friend_id: e.friend_id,
          kind: e.kind as FriendEntryKind,
          amount_paise: rupeesToPaise(e.amount),
          date: e.date,
          note: e.note || '',
          created_at: e.created_at,
        })),
        recurring: (recFinalRes.data || []).map((r) => ({
          id: r.id,
          amount_paise: rupeesToPaise(r.amount),
          category: r.category,
          account_id: r.account_id,
          day_of_month: r.day_of_month,
          note: r.note || '',
          last_generated_month: r.last_generated_month,
          created_at: r.created_at,
        })),
        autoGeneratedCount,
      };
    }

    return request<BootstrapData>('/api/bootstrap');
  },

  // Accounts
  async createAccount(input: {
    name: string;
    type: AccountType;
    openingBalance: string;
  }): Promise<Account> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('accounts')
        .insert({
          user_id: user.id,
          name: input.name,
          type: input.type,
          opening_balance: inputToDecimalString(input.openingBalance || '0'),
        })
        .select('id, name, type, opening_balance, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        name: data.name,
        type: data.type as AccountType,
        opening_balance_paise: rupeesToPaise(data.opening_balance),
        created_at: data.created_at,
      };
    }

    return request<Account>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateAccount(
    id: string,
    input: { name: string; type: AccountType; openingBalance: string }
  ): Promise<Account> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('accounts')
        .update({
          name: input.name,
          type: input.type,
          opening_balance: inputToDecimalString(input.openingBalance || '0'),
        })
        .eq('id', id)
        .eq('user_id', user.id)
        .select('id, name, type, opening_balance, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        name: data.name,
        type: data.type as AccountType,
        opening_balance_paise: rupeesToPaise(data.opening_balance),
        created_at: data.created_at,
      };
    }

    return request<Account>(`/api/accounts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async deleteAccount(id: string): Promise<void> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { error } = await supabase.from('accounts').delete().eq('id', id).eq('user_id', user.id);
      if (error) throw formatSupabaseError(error);
      return;
    }
    await request(`/api/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Categories
  async createCategory(name: string): Promise<Category> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('categories')
        .insert({
          user_id: user.id,
          name,
          is_preset: false,
        })
        .select('id, name, is_preset, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        name: data.name,
        is_preset: data.is_preset ? 1 : 0,
        created_at: data.created_at,
      };
    }

    return request<Category>('/api/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  async deleteCategory(id: string): Promise<void> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { error } = await supabase
        .from('categories')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id)
        .eq('is_preset', false);
      if (error) throw formatSupabaseError(error);
      return;
    }
    await request(`/api/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Transactions
  async createTransaction(input: {
    type: TransactionType;
    amount: string;
    category: string;
    accountId: string;
    date: string;
    note: string;
  }): Promise<Transaction> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('transactions')
        .insert({
          user_id: user.id,
          type: input.type,
          amount: inputToDecimalString(input.amount),
          category: input.category,
          account_id: input.accountId || null,
          date: input.date,
          note: input.note,
        })
        .select('id, type, amount, category, account_id, date, note, recurring_id, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        type: data.type as TransactionType,
        amount_paise: rupeesToPaise(data.amount),
        category: data.category,
        account_id: data.account_id,
        date: data.date,
        note: data.note || '',
        recurring_id: data.recurring_id,
        created_at: data.created_at,
      };
    }

    return request<Transaction>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateTransaction(
    id: string,
    input: {
      type: TransactionType;
      amount: string;
      category: string;
      accountId: string;
      date: string;
      note: string;
    }
  ): Promise<Transaction> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('transactions')
        .update({
          type: input.type,
          amount: inputToDecimalString(input.amount),
          category: input.category,
          account_id: input.accountId || null,
          date: input.date,
          note: input.note,
        })
        .eq('id', id)
        .eq('user_id', user.id)
        .select('id, type, amount, category, account_id, date, note, recurring_id, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        type: data.type as TransactionType,
        amount_paise: rupeesToPaise(data.amount),
        category: data.category,
        account_id: data.account_id,
        date: data.date,
        note: data.note || '',
        recurring_id: data.recurring_id,
        created_at: data.created_at,
      };
    }

    return request<Transaction>(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async deleteTransaction(id: string): Promise<void> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw formatSupabaseError(error);
      return;
    }
    await request(`/api/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Budgets
  async upsertBudget(input: { category: string; monthlyAmount: string }): Promise<Budget> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('budgets')
        .upsert(
          {
            user_id: user.id,
            category: input.category,
            monthly_amount: inputToDecimalString(input.monthlyAmount),
          },
          { onConflict: 'user_id,category' }
        )
        .select('id, category, monthly_amount, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        category: data.category,
        monthly_amount_paise: rupeesToPaise(data.monthly_amount),
        created_at: data.created_at,
      };
    }

    return request<Budget>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async deleteBudget(id: string): Promise<void> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { error } = await supabase.from('budgets').delete().eq('id', id).eq('user_id', user.id);
      if (error) throw formatSupabaseError(error);
      return;
    }
    await request(`/api/budgets/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Friends
  async createFriend(name: string): Promise<Friend> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('friends')
        .insert({ user_id: user.id, name })
        .select('id, name, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        name: data.name,
        created_at: data.created_at,
      };
    }

    return request<Friend>('/api/friends', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  async deleteFriend(id: string): Promise<void> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { error } = await supabase.from('friends').delete().eq('id', id).eq('user_id', user.id);
      if (error) throw formatSupabaseError(error);
      return;
    }
    await request(`/api/friends/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async createFriendEntry(
    friendId: string,
    input: { kind: FriendEntryKind; amount: string; date: string; note: string }
  ): Promise<FriendEntry> {
    if (supabase) {
      await getSupabaseUser();
      const { data, error } = await supabase
        .from('friend_entries')
        .insert({
          friend_id: friendId,
          kind: input.kind,
          amount: inputToDecimalString(input.amount),
          date: input.date,
          note: input.note,
        })
        .select('id, friend_id, kind, amount, date, note, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        friend_id: data.friend_id,
        kind: data.kind as FriendEntryKind,
        amount_paise: rupeesToPaise(data.amount),
        date: data.date,
        note: data.note || '',
        created_at: data.created_at,
      };
    }

    return request<FriendEntry>(`/api/friends/${encodeURIComponent(friendId)}/entries`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async deleteFriendEntry(id: string): Promise<void> {
    if (supabase) {
      await getSupabaseUser();
      const { error } = await supabase.from('friend_entries').delete().eq('id', id);
      if (error) throw formatSupabaseError(error);
      return;
    }
    await request(`/api/friend-entries/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Recurring
  async createRecurring(input: {
    amount: string;
    category: string;
    accountId: string;
    dayOfMonth: number;
    note: string;
  }): Promise<{ rule: RecurringRule; generated: number }> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('recurring')
        .insert({
          user_id: user.id,
          amount: inputToDecimalString(input.amount),
          category: input.category,
          account_id: input.accountId || null,
          day_of_month: input.dayOfMonth,
          note: input.note,
        })
        .select('id, amount, category, account_id, day_of_month, note, last_generated_month, created_at')
        .single();
      if (error) throw formatSupabaseError(error);

      const generated = await syncRecurringSupabase(user.id, [data]);
      const { data: refreshed } = await supabase
        .from('recurring')
        .select('id, amount, category, account_id, day_of_month, note, last_generated_month, created_at')
        .eq('id', data.id)
        .single();

      const row = refreshed || data;
      return {
        rule: {
          id: row.id,
          amount_paise: rupeesToPaise(row.amount),
          category: row.category,
          account_id: row.account_id,
          day_of_month: row.day_of_month,
          note: row.note || '',
          last_generated_month: row.last_generated_month,
          created_at: row.created_at,
        },
        generated,
      };
    }

    return request<{ rule: RecurringRule; generated: number }>('/api/recurring', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateRecurring(
    id: string,
    input: {
      amount: string;
      category: string;
      accountId: string;
      dayOfMonth: number;
      note: string;
    }
  ): Promise<RecurringRule> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { data, error } = await supabase
        .from('recurring')
        .update({
          amount: inputToDecimalString(input.amount),
          category: input.category,
          account_id: input.accountId || null,
          day_of_month: input.dayOfMonth,
          note: input.note,
        })
        .eq('id', id)
        .eq('user_id', user.id)
        .select('id, amount, category, account_id, day_of_month, note, last_generated_month, created_at')
        .single();
      if (error) throw formatSupabaseError(error);
      return {
        id: data.id,
        amount_paise: rupeesToPaise(data.amount),
        category: data.category,
        account_id: data.account_id,
        day_of_month: data.day_of_month,
        note: data.note || '',
        last_generated_month: data.last_generated_month,
        created_at: data.created_at,
      };
    }

    return request<RecurringRule>(`/api/recurring/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async deleteRecurring(id: string): Promise<void> {
    if (supabase) {
      const user = await getSupabaseUser();
      const { error } = await supabase.from('recurring').delete().eq('id', id).eq('user_id', user.id);
      if (error) throw formatSupabaseError(error);
      return;
    }
    await request(`/api/recurring/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async syncRecurring(): Promise<{ generated: number }> {
    if (supabase) {
      const user = await getSupabaseUser();
      const generated = await syncRecurringSupabase(user.id);
      return { generated };
    }
    return request<{ generated: number }>('/api/recurring/sync', { method: 'POST' });
  },
};
