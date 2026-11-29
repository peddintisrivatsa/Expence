import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Account, Transaction } from '../types/finance';
import { formatDisplayDate, formatINR } from './format';

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @)
  const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

export function exportTransactionsToCSV(
  transactions: Transaction[],
  accounts: Account[],
  filenameLabel: string
): void {
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const headers = ['Date', 'Type', 'Category', 'Account', 'Amount (INR)', 'Note'];

  const rows = transactions.map((tx) => [
    tx.date,
    tx.type === 'income' ? 'Income' : 'Expense',
    tx.category,
    tx.account_id ? accountMap.get(tx.account_id) || 'Unknown' : 'Unassigned',
    (tx.amount_paise / 100).toFixed(2),
    tx.note || '',
  ]);

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `rupeeledger-${filenameLabel}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportTransactionsToPDF(
  transactions: Transaction[],
  accounts: Account[],
  periodTitle: string,
  filenameLabel: string
): void {
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of transactions) {
    if (tx.type === 'income') totalIncome += tx.amount_paise;
    else totalExpense += tx.amount_paise;
  }
  const net = totalIncome - totalExpense;

  // Replace Rupee glyph with "Rs." for built-in PDF Helvetica font compatibility
  const pdfMoney = (paise: number) => formatINR(paise).replace('₹', 'Rs. ');

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('RupeeLedger Statement', 40, 48);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Period: ${periodTitle}   |   Transactions: ${transactions.length}`, 40, 66);

  doc.setFontSize(10);
  doc.setTextColor(22, 163, 74);
  doc.text(`Income: ${pdfMoney(totalIncome)}`, 40, 88);
  doc.setTextColor(220, 38, 38);
  doc.text(`Expenses: ${pdfMoney(totalExpense)}`, 200, 88);
  doc.setTextColor(15, 23, 42);
  doc.text(`Net: ${pdfMoney(net)}`, 360, 88);

  autoTable(doc, {
    startY: 106,
    head: [['Date', 'Type', 'Category', 'Account', 'Note', 'Amount']],
    body: transactions.map((tx) => [
      formatDisplayDate(tx.date),
      tx.type === 'income' ? 'Income' : 'Expense',
      tx.category,
      tx.account_id ? accountMap.get(tx.account_id) || '—' : '—',
      tx.note || '—',
      `${tx.type === 'income' ? '+' : '-'}${pdfMoney(tx.amount_paise)}`,
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      5: { halign: 'right' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  doc.save(`rupeeledger-${filenameLabel}.pdf`);
}
