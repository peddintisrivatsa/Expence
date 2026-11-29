const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/**
 * Formats integer paise into Indian Rupee notation (e.g. ₹1,25,000.50).
 * Keeps arithmetic in exact integer paise to avoid floating-point drift.
 */
export function formatINR(paise: number): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  return inrFormatter.format(safe / 100);
}

/**
 * Formats integer paise for chart axis ticks without decimal clutter when whole.
 */
export function formatINRCompact(paise: number): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  return inrCompactFormatter.format(safe / 100);
}

/**
 * Formats paise as plain decimal string for edit form inputs (e.g. "1250.50").
 */
export function paiseToInputValue(paise: number): string {
  const abs = Math.abs(paise);
  const sign = paise < 0 ? '-' : '';
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  if (frac === 0) return `${sign}${whole}`;
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

export function getCurrentMonthYM(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMonthLabel(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortMonth(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-IN', {
    month: 'short',
    year: '2-digit',
  });
}

export function getLastNMonths(anchorYM: string, count: number): string[] {
  const [y, m] = anchorYM.split('-').map(Number);
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(y, m - 1 - i, 1);
    result.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  }
  return result;
}
