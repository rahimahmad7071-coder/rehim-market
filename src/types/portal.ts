export type PaymentMode = 'UPI / Online' | 'Cash' | 'Bank Transfer' | 'Cheque';

export const PAYMENT_MODES: PaymentMode[] = [
  'UPI / Online',
  'Cash',
  'Bank Transfer',
  'Cheque',
];

export interface MonthSummary {
  monthYear: string; // YYYY-MM
  rentAmount: number;
  paidAmount: number;
  remainingBalance: number;
  status: string;
  paymentMode?: string;
  receiptNumber?: string;
  lastPaidAtMillis?: number;
}

export interface ApprovedReceipt {
  id: string;
  receiptNumber: string;
  monthYear: string;
  amountPaid: number;
  paymentMode: string;
  transactionRef: string;
  notes: string;
  approvedAtMillis: number;
  shopNumber: string;
  tenantName: string;
  phoneLast4: string;
}

export interface TenantPortalData {
  portalId: string;
  marketId: string;
  marketName: string;
  landlordName: string;
  portalEnabled: boolean;
  boundUid: string | null;
  boundEmail: string;
  tenantLocalId: string;
  tenantName: string;
  shopNumber: string;
  phoneLast4: string;
  monthlyRent: number;
  dueDay: number;
  totalPaidAllTime: number;
  totalPendingAllTime: number;
  monthSummaries: MonthSummary[];
  receipts: ApprovedReceipt[];
}

export interface RentSubmission {
  id: string;
  marketId: string;
  portalId: string;
  submitterUid: string;
  tenantLocalId: string;
  tenantName: string;
  shopNumber: string;
  phoneLast4: string;
  monthYear: string;
  amountPaid: number;
  paymentMode: string;
  transactionRef: string;
  notes: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  receiptNumber: string;
  reviewNote: string;
  approvedAtMillis: number;
  createdAtMillis: number;
  updatedAtMillis: number;
}

function toNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toStringVal(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return fallback;
}

export function toMillis(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    // Handle seconds vs milliseconds
    return val > 0 && val < 1e11 ? val * 1000 : val;
  }
  if (val && typeof val === 'object') {
    const maybeTs = val as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      return maybeTs.toMillis();
    }
    if (typeof maybeTs.seconds === 'number') {
      return maybeTs.seconds * 1000;
    }
    if (typeof maybeTs._seconds === 'number') {
      return maybeTs._seconds * 1000;
    }
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function normalizeMonthSummary(raw: Record<string, unknown>, fallbackKey?: string): MonthSummary {
  const monthYear = toStringVal(raw.monthYear || raw.month || fallbackKey || '');
  const rentAmount = toNumber(raw.rentAmount ?? raw.expectedRent ?? raw.monthlyRent ?? raw.amountDue ?? raw.totalRent, 0);
  const paidAmount = toNumber(raw.paidAmount ?? raw.amountPaid ?? raw.paid, 0);
  const remainingBalance = toNumber(
    raw.remainingBalance ?? raw.pendingAmount ?? raw.balance ?? raw.dueAmount,
    Math.max(0, rentAmount - paidAmount)
  );
  const rawStatus = toStringVal(raw.status).toUpperCase();
  const status =
    rawStatus ||
    (remainingBalance <= 0 && paidAmount > 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID');

  return {
    monthYear,
    rentAmount,
    paidAmount,
    remainingBalance,
    status,
    paymentMode: toStringVal(raw.paymentMode || raw.mode || ''),
    receiptNumber: toStringVal(raw.receiptNumber || ''),
    lastPaidAtMillis: toMillis(raw.lastPaidAtMillis ?? raw.paidAtMillis ?? raw.updatedAtMillis ?? raw.paidAt ?? raw.date),
  };
}

export function normalizeReceipt(
  raw: Record<string, unknown>,
  index: number,
  defaults: { shopNumber: string; tenantName: string; phoneLast4: string }
): ApprovedReceipt {
  const receiptNumber = toStringVal(raw.receiptNumber || raw.receiptNo || `REC-${index + 1}`);
  const approvedAtMillis = toMillis(
    raw.approvedAtMillis ?? raw.paidAtMillis ?? raw.createdAtMillis ?? raw.approvedAt ?? raw.paidAt ?? raw.date
  );
  return {
    id: toStringVal(raw.id || receiptNumber || `receipt-${index}`),
    receiptNumber,
    monthYear: toStringVal(raw.monthYear || raw.month || ''),
    amountPaid: toNumber(raw.amountPaid ?? raw.amount ?? raw.paidAmount, 0),
    paymentMode: toStringVal(raw.paymentMode || raw.mode || 'UPI / Online'),
    transactionRef: toStringVal(raw.transactionRef || raw.utr || raw.reference || ''),
    notes: toStringVal(raw.notes || raw.note || ''),
    approvedAtMillis,
    shopNumber: toStringVal(raw.shopNumber || defaults.shopNumber),
    tenantName: toStringVal(raw.tenantName || defaults.tenantName),
    phoneLast4: toStringVal(raw.phoneLast4 || defaults.phoneLast4),
  };
}

export function normalizePortalData(
  portalId: string,
  marketId: string,
  raw: Record<string, unknown>
): TenantPortalData {
  const shopNumber = toStringVal(raw.shopNumber || raw.shopNo || '');
  const tenantName = toStringVal(raw.tenantName || raw.name || 'Tenant');
  const phoneLast4 = toStringVal(raw.phoneLast4 || '');

  // Normalize monthSummaries (array or map)
  const summariesList: MonthSummary[] = [];
  if (Array.isArray(raw.monthSummaries)) {
    for (const item of raw.monthSummaries) {
      if (item && typeof item === 'object') {
        const s = normalizeMonthSummary(item as Record<string, unknown>);
        if (s.monthYear) summariesList.push(s);
      }
    }
  } else if (raw.monthSummaries && typeof raw.monthSummaries === 'object') {
    for (const [k, v] of Object.entries(raw.monthSummaries as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        const s = normalizeMonthSummary(v as Record<string, unknown>, k);
        if (s.monthYear) summariesList.push(s);
      }
    }
  }
  summariesList.sort((a, b) => b.monthYear.localeCompare(a.monthYear));

  // Normalize receipts (array or map)
  const receiptsList: ApprovedReceipt[] = [];
  const receiptDefaults = { shopNumber, tenantName, phoneLast4 };
  if (Array.isArray(raw.receipts)) {
    raw.receipts.forEach((item, idx) => {
      if (item && typeof item === 'object') {
        receiptsList.push(normalizeReceipt(item as Record<string, unknown>, idx, receiptDefaults));
      }
    });
  } else if (raw.receipts && typeof raw.receipts === 'object') {
    Object.values(raw.receipts as Record<string, unknown>).forEach((item, idx) => {
      if (item && typeof item === 'object') {
        receiptsList.push(normalizeReceipt(item as Record<string, unknown>, idx, receiptDefaults));
      }
    });
  }
  receiptsList.sort((a, b) => (b.approvedAtMillis - a.approvedAtMillis) || b.monthYear.localeCompare(a.monthYear));

  return {
    portalId,
    marketId: toStringVal(raw.marketId || marketId),
    marketName: toStringVal(raw.marketName || 'Haroon Market'),
    landlordName: toStringVal(raw.landlordName || 'Rahim Ahmad'),
    portalEnabled: raw.portalEnabled === true,
    boundUid: typeof raw.boundUid === 'string' && raw.boundUid.trim() !== '' ? raw.boundUid : null,
    boundEmail: toStringVal(raw.boundEmail || ''),
    tenantLocalId: toStringVal(raw.tenantLocalId ?? ''),
    tenantName,
    shopNumber,
    phoneLast4,
    monthlyRent: toNumber(raw.monthlyRent, 0),
    dueDay: toNumber(raw.dueDay, 5),
    totalPaidAllTime: toNumber(raw.totalPaidAllTime, 0),
    totalPendingAllTime: toNumber(raw.totalPendingAllTime, 0),
    monthSummaries: summariesList,
    receipts: receiptsList,
  };
}

export function normalizeSubmission(id: string, raw: Record<string, unknown>): RentSubmission {
  return {
    id,
    marketId: toStringVal(raw.marketId),
    portalId: toStringVal(raw.portalId),
    submitterUid: toStringVal(raw.submitterUid),
    tenantLocalId: toStringVal(raw.tenantLocalId),
    tenantName: toStringVal(raw.tenantName),
    shopNumber: toStringVal(raw.shopNumber),
    phoneLast4: toStringVal(raw.phoneLast4),
    monthYear: toStringVal(raw.monthYear),
    amountPaid: toNumber(raw.amountPaid, 0),
    paymentMode: toStringVal(raw.paymentMode),
    transactionRef: toStringVal(raw.transactionRef),
    notes: toStringVal(raw.notes),
    status: toStringVal(raw.status, 'PENDING').toUpperCase(),
    receiptNumber: toStringVal(raw.receiptNumber),
    reviewNote: toStringVal(raw.reviewNote),
    approvedAtMillis: toMillis(raw.approvedAtMillis),
    createdAtMillis: toMillis(raw.createdAt),
    updatedAtMillis: toMillis(raw.updatedAt),
  };
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

export function formatINRPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
  return `Rs. ${formatted}`;
}

export function getCurrentMonthYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthYearLabel(monthYear: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthYear.trim());
  if (!match) return monthYear || 'Unknown Month';
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const date = new Date(year, monthIdx, 1);
  if (Number.isNaN(date.getTime())) return monthYear;
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(date);
}

export function formatDateTime(millis: number): string {
  if (!millis || millis <= 0) return 'Recently';
  const date = new Date(millis);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateOnly(millis: number): string {
  if (!millis || millis <= 0) return '—';
  const date = new Date(millis);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatOrdinalDay(day: number): string {
  if (!Number.isFinite(day) || day <= 0) return '5th';
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}
