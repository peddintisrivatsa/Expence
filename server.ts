import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = path.resolve(process.cwd(), process.env.DB_PATH || './data/rupeeledger.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('Savings', 'Current', 'Cash', 'Wallet', 'Credit card')),
    opening_balance_paise INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    is_preset INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, name)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK(type IN ('expense', 'income')),
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    category TEXT NOT NULL,
    account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    recurring_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    monthly_amount_paise INTEGER NOT NULL CHECK(monthly_amount_paise > 0),
    created_at TEXT NOT NULL,
    UNIQUE(user_id, category)
  );

  CREATE TABLE IF NOT EXISTS friends (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS friend_entries (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES friends(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('owes_me', 'i_owe', 'saved_in', 'saved_out')),
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    date TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS recurring (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    category TEXT NOT NULL,
    account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    day_of_month INTEGER NOT NULL CHECK(day_of_month >= 1 AND day_of_month <= 28),
    note TEXT NOT NULL DEFAULT '',
    last_generated_month TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);
  CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date DESC);
  CREATE INDEX IF NOT EXISTS idx_budgets_user ON budgets(user_id);
  CREATE INDEX IF NOT EXISTS idx_friends_user ON friends(user_id);
  CREATE INDEX IF NOT EXISTS idx_friend_entries_friend ON friend_entries(friend_id, date DESC);
  CREATE INDEX IF NOT EXISTS idx_recurring_user ON recurring(user_id);
`);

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

const ACCOUNT_TYPES = new Set(['Savings', 'Current', 'Cash', 'Wallet', 'Credit card']);
const FRIEND_KINDS = new Set(['owes_me', 'i_owe', 'saved_in', 'saved_out']);
const SESSION_COOKIE_NAME = 'rl_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface AuthUser {
  id: string;
  email: string;
  name: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

function nowIso(): string {
  return new Date().toISOString();
}

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string' && xfProto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  // CSRF guard for state-changing requests authenticated via cookies
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    const hasBearer =
      typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
    const requestedWith = req.headers['x-requested-with'];
    if (!hasBearer && requestedWith !== 'RupeeLedger') {
      res.status(403).json({ error: 'Missing request confirmation header.' });
      return;
    }
  }

  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  const tokenHash = sha256(token);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as { id: string; email: string; name: string; expires_at: string } | undefined;

  if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  req.user = { id: row.id, email: row.email, name: row.name };
  next();
}

function parseRupeesToPaise(input: unknown, allowZeroOrNegative = false): number | null {
  if (typeof input !== 'number' && typeof input !== 'string') return null;
  const str = String(input).trim();
  if (!str || !/^-?\d+(\.\d{1,2})?$/.test(str)) {
    const num = Number(str);
    if (!Number.isFinite(num)) return null;
    const paise = Math.round(num * 100);
    if (!allowZeroOrNegative && paise <= 0) return null;
    if (Math.abs(paise) > 99999999999) return null;
    return paise;
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [whole, frac = ''] = unsigned.split('.');
  const paiseAbs = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  const paise = negative ? -paiseAbs : paiseAbs;
  if (!Number.isSafeInteger(paise)) return null;
  if (!allowZeroOrNegative && paise <= 0) return null;
  if (Math.abs(paise) > 99999999999) return null;
  return paise;
}

function isValidDateStr(dateStr: unknown): dateStr is string {
  if (typeof dateStr !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function cleanText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function nextMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (m === 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

function getTodayParts(): { yearMonth: string; day: number } {
  // Use local server date formatted as YYYY-MM-DD (or IST offset? Standard local ISO slice is consistent with client YYYY-MM-DD)
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = now.getDate();
  return { yearMonth: `${y}-${m}`, day: d };
}

function syncRecurringForUser(userId: string): number {
  const { yearMonth: currentYM, day: currentDay } = getTodayParts();
  const rules = db
    .prepare(
      `SELECT id, amount_paise, category, account_id, day_of_month, note, last_generated_month
       FROM recurring WHERE user_id = ?`
    )
    .all(userId) as Array<{
    id: string;
    amount_paise: number;
    category: string;
    account_id: string | null;
    day_of_month: number;
    note: string;
    last_generated_month: string | null;
  }>;

  if (rules.length === 0) return 0;

  let generatedCount = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    const insertTx = db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount_paise, category, account_id, date, note, recurring_id, created_at)
       VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?)`
    );
    const checkExisting = db.prepare(
      `SELECT 1 FROM transactions WHERE user_id = ? AND recurring_id = ? AND date LIKE ? LIMIT 1`
    );
    const updateRule = db.prepare(
      `UPDATE recurring SET last_generated_month = ? WHERE id = ? AND user_id = ?`
    );

    for (const rule of rules) {
      let cursorYM = rule.last_generated_month ? nextMonth(rule.last_generated_month) : currentYM;
      let latestGenerated: string | null = rule.last_generated_month;
      let safety = 0;

      while (cursorYM <= currentYM && safety < 60) {
        safety += 1;
        const isDue = cursorYM < currentYM || (cursorYM === currentYM && currentDay >= rule.day_of_month);
        if (!isDue) break;

        const exists = checkExisting.get(userId, rule.id, `${cursorYM}-%`);
        if (!exists) {
          const txDate = `${cursorYM}-${String(rule.day_of_month).padStart(2, '0')}`;
          const txNote = rule.note ? `${rule.note} (Recurring)` : 'Recurring expense';
          insertTx.run(
            crypto.randomUUID(),
            userId,
            rule.amount_paise,
            rule.category,
            rule.account_id,
            txDate,
            txNote,
            rule.id,
            nowIso()
          );
          generatedCount += 1;
        }
        latestGenerated = cursorYM;
        cursorYM = nextMonth(cursorYM);
      }

      if (latestGenerated && latestGenerated !== rule.last_generated_month) {
        updateRule.run(latestGenerated, rule.id, userId);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return generatedCount;
}

function seedPresetCategories(userId: string): void {
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO categories (id, user_id, name, is_preset, created_at) VALUES (?, ?, ?, 1, ?)`
  );
  const ts = nowIso();
  for (const name of PRESET_CATEGORIES) {
    stmt.run(crypto.randomUUID(), userId, name, ts);
  }
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// --- Auth Routes ---
app.post('/api/auth/register', (req: Request, res: Response) => {
  const email = cleanText(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const name = cleanText(req.body?.name, 80) || email.split('@')[0] || 'User';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }

  const userId = crypto.randomUUID();
  const pwHash = hashPassword(password);
  const ts = nowIso();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
      userId,
      email,
      name,
      pwHash,
      ts
    );
    seedPresetCategories(userId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Register error:', err);
    res.status(500).json({ error: 'Could not create account.' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    sha256(token),
    userId,
    expiresAt,
    nowIso()
  );

  setSessionCookie(req, res, token);
  res.status(201).json({
    user: { id: userId, email, name },
    token,
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const email = cleanText(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db
    .prepare('SELECT id, email, name, password_hash FROM users WHERE email = ?')
    .get(email) as { id: string; email: string; name: string; password_hash: string } | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    sha256(token),
    row.id,
    expiresAt,
    nowIso()
  );

  setSessionCookie(req, res, token);
  res.json({
    user: { id: row.id, email: row.email, name: row.name },
    token,
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = extractToken(req);
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

// --- Bootstrap (Full User Dataset + Recurring Catch-up) ---
app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  seedPresetCategories(userId);
  const autoGeneratedCount = syncRecurringForUser(userId);

  const accounts = db
    .prepare('SELECT id, name, type, opening_balance_paise, created_at FROM accounts WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId);
  const categories = db
    .prepare('SELECT id, name, is_preset, created_at FROM categories WHERE user_id = ? ORDER BY is_preset DESC, name ASC')
    .all(userId);
  const transactions = db
    .prepare(
      `SELECT id, type, amount_paise, category, account_id, date, note, recurring_id, created_at
       FROM transactions WHERE user_id = ? ORDER BY date DESC, created_at DESC`
    )
    .all(userId);
  const budgets = db
    .prepare('SELECT id, category, monthly_amount_paise, created_at FROM budgets WHERE user_id = ? ORDER BY category ASC')
    .all(userId);
  const friends = db
    .prepare('SELECT id, name, created_at FROM friends WHERE user_id = ? ORDER BY name ASC')
    .all(userId);
  const friendEntries = db
    .prepare(
      `SELECT id, friend_id, kind, amount_paise, date, note, created_at
       FROM friend_entries WHERE user_id = ? ORDER BY date DESC, created_at DESC`
    )
    .all(userId);
  const recurring = db
    .prepare(
      `SELECT id, amount_paise, category, account_id, day_of_month, note, last_generated_month, created_at
       FROM recurring WHERE user_id = ? ORDER BY day_of_month ASC, created_at DESC`
    )
    .all(userId);

  res.json({
    accounts,
    categories,
    transactions,
    budgets,
    friends,
    friendEntries,
    recurring,
    autoGeneratedCount,
  });
});

// --- Accounts ---
app.post('/api/accounts', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const name = cleanText(req.body?.name, 80);
  const type = cleanText(req.body?.type, 30);
  const openingPaise = parseRupeesToPaise(req.body?.openingBalance ?? 0, true);

  if (!name) {
    res.status(400).json({ error: 'Account name is required.' });
    return;
  }
  if (!ACCOUNT_TYPES.has(type)) {
    res.status(400).json({ error: 'Invalid account type.' });
    return;
  }
  if (openingPaise === null) {
    res.status(400).json({ error: 'Invalid opening balance amount.' });
    return;
  }

  const id = crypto.randomUUID();
  const createdAt = nowIso();
  db.prepare(
    'INSERT INTO accounts (id, user_id, name, type, opening_balance_paise, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, userId, name, type, openingPaise, createdAt);

  res.status(201).json({ id, name, type, opening_balance_paise: openingPaise, created_at: createdAt });
});

app.put('/api/accounts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const name = cleanText(req.body?.name, 80);
  const type = cleanText(req.body?.type, 30);
  const openingPaise = parseRupeesToPaise(req.body?.openingBalance ?? 0, true);

  if (!name || !ACCOUNT_TYPES.has(type) || openingPaise === null) {
    res.status(400).json({ error: 'Please provide a valid account name, type, and opening balance.' });
    return;
  }

  const result = db
    .prepare('UPDATE accounts SET name = ?, type = ?, opening_balance_paise = ? WHERE id = ? AND user_id = ?')
    .run(name, type, openingPaise, id, userId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  res.json({ id, name, type, opening_balance_paise: openingPaise });
});

app.delete('/api/accounts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const result = db.prepare('DELETE FROM accounts WHERE id = ? AND user_id = ?').run(id, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  res.json({ ok: true });
});

// --- Categories ---
app.post('/api/categories', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const name = cleanText(req.body?.name, 50);
  if (!name) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }

  const existing = db
    .prepare('SELECT id, name, is_preset, created_at FROM categories WHERE user_id = ? AND LOWER(name) = LOWER(?)')
    .get(userId, name);
  if (existing) {
    res.status(409).json({ error: 'That category already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const createdAt = nowIso();
  db.prepare('INSERT INTO categories (id, user_id, name, is_preset, created_at) VALUES (?, ?, ?, 0, ?)').run(
    id,
    userId,
    name,
    createdAt
  );
  res.status(201).json({ id, name, is_preset: 0, created_at: createdAt });
});

app.delete('/api/categories/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const cat = db.prepare('SELECT id, is_preset FROM categories WHERE id = ? AND user_id = ?').get(id, userId) as
    | { id: string; is_preset: number }
    | undefined;
  if (!cat) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  if (cat.is_preset === 1) {
    res.status(400).json({ error: 'Preset categories cannot be deleted.' });
    return;
  }
  db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?').run(id, userId);
  res.json({ ok: true });
});

// --- Transactions ---
app.post('/api/transactions', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const type = req.body?.type;
  const amountPaise = parseRupeesToPaise(req.body?.amount, false);
  const category = cleanText(req.body?.category, 50);
  const accountIdRaw = cleanText(req.body?.accountId, 80);
  const accountId = accountIdRaw || null;
  const date = req.body?.date;
  const note = cleanText(req.body?.note, 500);

  if (type !== 'expense' && type !== 'income') {
    res.status(400).json({ error: 'Transaction type must be expense or income.' });
    return;
  }
  if (amountPaise === null) {
    res.status(400).json({ error: 'Amount must be greater than ₹0.' });
    return;
  }
  if (!category) {
    res.status(400).json({ error: 'Category is required.' });
    return;
  }
  if (!isValidDateStr(date)) {
    res.status(400).json({ error: 'Please enter a valid date (YYYY-MM-DD).' });
    return;
  }
  if (accountId) {
    const acc = db.prepare('SELECT 1 FROM accounts WHERE id = ? AND user_id = ?').get(accountId, userId);
    if (!acc) {
      res.status(400).json({ error: 'Selected bank account does not exist.' });
      return;
    }
  }

  const id = crypto.randomUUID();
  const createdAt = nowIso();
  db.prepare(
    `INSERT INTO transactions (id, user_id, type, amount_paise, category, account_id, date, note, recurring_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
  ).run(id, userId, type, amountPaise, category, accountId, date, note, createdAt);

  res.status(201).json({
    id,
    type,
    amount_paise: amountPaise,
    category,
    account_id: accountId,
    date,
    note,
    recurring_id: null,
    created_at: createdAt,
  });
});

app.put('/api/transactions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const type = req.body?.type;
  const amountPaise = parseRupeesToPaise(req.body?.amount, false);
  const category = cleanText(req.body?.category, 50);
  const accountIdRaw = cleanText(req.body?.accountId, 80);
  const accountId = accountIdRaw || null;
  const date = req.body?.date;
  const note = cleanText(req.body?.note, 500);

  if ((type !== 'expense' && type !== 'income') || amountPaise === null || !category || !isValidDateStr(date)) {
    res.status(400).json({ error: 'Invalid transaction fields. Amount must be > 0 and date valid.' });
    return;
  }
  if (accountId) {
    const acc = db.prepare('SELECT 1 FROM accounts WHERE id = ? AND user_id = ?').get(accountId, userId);
    if (!acc) {
      res.status(400).json({ error: 'Selected bank account does not exist.' });
      return;
    }
  }

  const result = db
    .prepare(
      `UPDATE transactions
       SET type = ?, amount_paise = ?, category = ?, account_id = ?, date = ?, note = ?
       WHERE id = ? AND user_id = ?`
    )
    .run(type, amountPaise, category, accountId, date, note, id, userId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  res.json({
    id,
    type,
    amount_paise: amountPaise,
    category,
    account_id: accountId,
    date,
    note,
  });
});

app.delete('/api/transactions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const result = db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(id, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }
  res.json({ ok: true });
});

// --- Budgets ---
app.post('/api/budgets', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const category = cleanText(req.body?.category, 50);
  const monthlyPaise = parseRupeesToPaise(req.body?.monthlyAmount, false);

  if (!category) {
    res.status(400).json({ error: 'Category is required.' });
    return;
  }
  if (monthlyPaise === null) {
    res.status(400).json({ error: 'Monthly budget amount must be greater than ₹0.' });
    return;
  }

  const existing = db
    .prepare('SELECT id, created_at FROM budgets WHERE user_id = ? AND category = ?')
    .get(userId, category) as { id: string; created_at: string } | undefined;

  if (existing) {
    db.prepare('UPDATE budgets SET monthly_amount_paise = ? WHERE id = ? AND user_id = ?').run(
      monthlyPaise,
      existing.id,
      userId
    );
    res.json({
      id: existing.id,
      category,
      monthly_amount_paise: monthlyPaise,
      created_at: existing.created_at,
    });
    return;
  }

  const id = crypto.randomUUID();
  const createdAt = nowIso();
  db.prepare(
    'INSERT INTO budgets (id, user_id, category, monthly_amount_paise, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, userId, category, monthlyPaise, createdAt);

  res.status(201).json({
    id,
    category,
    monthly_amount_paise: monthlyPaise,
    created_at: createdAt,
  });
});

app.delete('/api/budgets/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const result = db.prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?').run(id, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Budget not found.' });
    return;
  }
  res.json({ ok: true });
});

// --- Friends & Friend Entries ---
app.post('/api/friends', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const name = cleanText(req.body?.name, 80);
  if (!name) {
    res.status(400).json({ error: 'Friend name is required.' });
    return;
  }

  const id = crypto.randomUUID();
  const createdAt = nowIso();
  db.prepare('INSERT INTO friends (id, user_id, name, created_at) VALUES (?, ?, ?, ?)').run(
    id,
    userId,
    name,
    createdAt
  );
  res.status(201).json({ id, name, created_at: createdAt });
});

app.delete('/api/friends/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const result = db.prepare('DELETE FROM friends WHERE id = ? AND user_id = ?').run(id, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Friend not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/friends/:friendId/entries', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const friendId = req.params.friendId;
  const kind = cleanText(req.body?.kind, 20);
  const amountPaise = parseRupeesToPaise(req.body?.amount, false);
  const date = req.body?.date;
  const note = cleanText(req.body?.note, 500);

  const friend = db.prepare('SELECT id FROM friends WHERE id = ? AND user_id = ?').get(friendId, userId);
  if (!friend) {
    res.status(404).json({ error: 'Friend not found.' });
    return;
  }
  if (!FRIEND_KINDS.has(kind)) {
    res.status(400).json({ error: 'Invalid entry kind.' });
    return;
  }
  if (amountPaise === null) {
    res.status(400).json({ error: 'Amount must be greater than ₹0.' });
    return;
  }
  if (!isValidDateStr(date)) {
    res.status(400).json({ error: 'Please enter a valid date.' });
    return;
  }

  const id = crypto.randomUUID();
  const createdAt = nowIso();
  db.prepare(
    `INSERT INTO friend_entries (id, user_id, friend_id, kind, amount_paise, date, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, friendId, kind, amountPaise, date, note, createdAt);

  res.status(201).json({
    id,
    friend_id: friendId,
    kind,
    amount_paise: amountPaise,
    date,
    note,
    created_at: createdAt,
  });
});

app.delete('/api/friend-entries/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const result = db.prepare('DELETE FROM friend_entries WHERE id = ? AND user_id = ?').run(id, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Entry not found.' });
    return;
  }
  res.json({ ok: true });
});

// --- Recurring Expenses ---
app.post('/api/recurring', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const amountPaise = parseRupeesToPaise(req.body?.amount, false);
  const category = cleanText(req.body?.category, 50);
  const accountIdRaw = cleanText(req.body?.accountId, 80);
  const accountId = accountIdRaw || null;
  const dayOfMonth = Number(req.body?.dayOfMonth);
  const note = cleanText(req.body?.note, 500);

  if (amountPaise === null) {
    res.status(400).json({ error: 'Amount must be greater than ₹0.' });
    return;
  }
  if (!category) {
    res.status(400).json({ error: 'Category is required.' });
    return;
  }
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 28) {
    res.status(400).json({ error: 'Day of month must be between 1 and 28.' });
    return;
  }
  if (accountId) {
    const acc = db.prepare('SELECT 1 FROM accounts WHERE id = ? AND user_id = ?').get(accountId, userId);
    if (!acc) {
      res.status(400).json({ error: 'Selected bank account does not exist.' });
      return;
    }
  }

  const id = crypto.randomUUID();
  const createdAt = nowIso();
  db.prepare(
    `INSERT INTO recurring (id, user_id, amount_paise, category, account_id, day_of_month, note, last_generated_month, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`
  ).run(id, userId, amountPaise, category, accountId, dayOfMonth, note, createdAt);

  const generated = syncRecurringForUser(userId);
  const saved = db
    .prepare(
      `SELECT id, amount_paise, category, account_id, day_of_month, note, last_generated_month, created_at
       FROM recurring WHERE id = ? AND user_id = ?`
    )
    .get(id, userId);

  res.status(201).json({ rule: saved, generated });
});

app.put('/api/recurring/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const amountPaise = parseRupeesToPaise(req.body?.amount, false);
  const category = cleanText(req.body?.category, 50);
  const accountIdRaw = cleanText(req.body?.accountId, 80);
  const accountId = accountIdRaw || null;
  const dayOfMonth = Number(req.body?.dayOfMonth);
  const note = cleanText(req.body?.note, 500);

  if (
    amountPaise === null ||
    !category ||
    !Number.isInteger(dayOfMonth) ||
    dayOfMonth < 1 ||
    dayOfMonth > 28
  ) {
    res.status(400).json({ error: 'Invalid recurring rule parameters.' });
    return;
  }
  if (accountId) {
    const acc = db.prepare('SELECT 1 FROM accounts WHERE id = ? AND user_id = ?').get(accountId, userId);
    if (!acc) {
      res.status(400).json({ error: 'Selected bank account does not exist.' });
      return;
    }
  }

  const result = db
    .prepare(
      `UPDATE recurring
       SET amount_paise = ?, category = ?, account_id = ?, day_of_month = ?, note = ?
       WHERE id = ? AND user_id = ?`
    )
    .run(amountPaise, category, accountId, dayOfMonth, note, id, userId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Recurring rule not found.' });
    return;
  }

  const updated = db
    .prepare(
      `SELECT id, amount_paise, category, account_id, day_of_month, note, last_generated_month, created_at
       FROM recurring WHERE id = ? AND user_id = ?`
    )
    .get(id, userId);

  res.json(updated);
});

app.delete('/api/recurring/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = req.params.id;
  const result = db.prepare('DELETE FROM recurring WHERE id = ? AND user_id = ?').run(id, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Recurring rule not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/recurring/sync', requireAuth, (req: AuthedRequest, res: Response) => {
  const generated = syncRecurringForUser(req.user!.id);
  res.json({ generated });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
            'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });'
          );
          res.type('application/javascript').send(patched);
          return;
        }
      } catch {
        // Fall through to default Vite middleware
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RupeeLedger server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
