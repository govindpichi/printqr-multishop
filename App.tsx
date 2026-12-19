export type FileStatus = 'converting' | 'ready' | 'error';

export interface PreflightCheckItem {
  name: string;
  size: number;
  pageCount: number;
  status?: FileStatus;
}

export interface PreflightInput {
  items: PreflightCheckItem[];
  maxFileBytes: number;
  copies: number;
  hasSelectedServiceOrSize: boolean;
}

export function runOrderPreflight(input: PreflightInput): string[] {
  const issues: string[] = [];
  if (input.items.length === 0) {
    issues.push('Please attach at least one document or photo.');
  }
  if (input.copies < 1 || !Number.isInteger(input.copies)) {
    issues.push('Copies must be at least 1.');
  }
  if (!input.hasSelectedServiceOrSize) {
    issues.push('Select a paper size or service option before submitting.');
  }
  for (const item of input.items) {
    if (item.status === 'converting') {
      issues.push(`"${item.name}" is still converting. Please wait a moment.`);
    } else if (item.status === 'error' || item.pageCount <= 0) {
      issues.push(`"${item.name}" failed to process or has 0 pages. Retry or remove it.`);
    }
    if (item.size > input.maxFileBytes) {
      const mb = (input.maxFileBytes / (1024 * 1024)).toFixed(0);
      issues.push(`"${item.name}" exceeds the ${mb} MB limit.`);
    }
  }
  return issues;
}

export const AUTO_DELETE_RETENTION_NOTICE =
  'Uploaded print files are automatically deleted after 24 hours.';

export function isFileExpired24h(createdAtIso: string, nowMs = Date.now()): boolean {
  const createdMs = new Date(createdAtIso).getTime();
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;
  return Number.isFinite(createdMs) && nowMs - createdMs >= twentyFourHoursMs;
}

export interface ReprintSnapshot<TOrder = unknown> {
  orderNumber: string;
  createdAt: string;
  payload: TOrder;
}

export function buildReprintSnapshot<TOrder>(orderNumber: string, payload: TOrder): ReprintSnapshot<TOrder> {
  return {
    orderNumber,
    createdAt: new Date().toISOString(),
    payload,
  };
}

export interface ShiftCheckpoint {
  id: string;
  settledAtIso: string;
  istDateKey: string;
  note?: string;
}

export function createShiftCheckpoint(note?: string, now = new Date()): ShiftCheckpoint {
  return {
    id: `shift-${now.getTime()}`,
    settledAtIso: now.toISOString(),
    istDateKey: getIstDateKey(now),
    note: note?.trim() || undefined,
  };
}

export function getShiftSummarySinceCheckpoint(
  entries: EarningEntry[],
  checkpoint: ShiftCheckpoint | null
) {
  const sinceMs = checkpoint ? new Date(checkpoint.settledAtIso).getTime() : 0;
  const activeEntries = entries.filter((e) => {
    const t = new Date(e.createdAt).getTime();
    return Number.isFinite(t) && t >= sinceMs;
  });
  const onlineSince = activeEntries
    .filter((e) => e.channel === 'online')
    .reduce((sum, e) => sum + e.amount, 0);
  const offlineSince = activeEntries
    .filter((e) => e.channel === 'offline')
    .reduce((sum, e) => sum + e.amount, 0);
  return {
    onlineSince,
    offlineSince,
    totalSince: onlineSince + offlineSince,
    settledAtIso: checkpoint?.settledAtIso ?? null,
    note: checkpoint?.note ?? null,
  };
}

export interface PriceBreakdown {
  baseAmount: number;
  addonsAmount: number;
  discountAmount: number;
  totalAmount: number;
  totalSheets: number;
}

export function calculateSharedPriceBreakdown(params: {
  items: Array<{ pages: number; copies: number; ratePerSheet: number; doubleSided?: boolean }>;
  addonsAmount?: number;
  discountAmount?: number;
}): PriceBreakdown {
  let baseAmount = 0;
  let totalSheets = 0;
  for (const item of params.items) {
    const pages = Math.max(0, Number(item.pages) || 0);
    const copies = Math.max(1, Number(item.copies) || 1);
    const sheets = (item.doubleSided ? Math.ceil(pages / 2) : pages) * copies;
    const rate = Math.max(0, Number(item.ratePerSheet) || 0);
    totalSheets += sheets;
    baseAmount += sheets * rate;
  }
  const addonsAmount = Math.max(0, Number(params.addonsAmount) || 0);
  const discountAmount = Math.max(0, Number(params.discountAmount) || 0);
  const totalAmount = Math.max(0, baseAmount + addonsAmount - discountAmount);
  return { baseAmount, addonsAmount, discountAmount, totalAmount, totalSheets };
}

export function getQuickCounterNextStatus(currentStatus: string): 'processing' | 'completed' {
  return currentStatus === 'processing' ? 'completed' : 'processing';
}

export const MOBILE_SAFE_CONTAINER_CLASSES = 'overflow-x-auto pb-24 max-w-full';
export const MOBILE_TAB_STRIP_CLASSES = 'flex items-center gap-1 overflow-x-auto whitespace-nowrap no-scrollbar';

export function isAllowedSafeAdCategory(category?: string): boolean {
  const normalized = (category || '').toLowerCase().trim();
  if (!normalized) return true;
  const blocked = ['adult', 'nsfw', 'dating', 'escort', 'gambling', 'casino'];
  return !blocked.some((b) => normalized.includes(b));
}

export async function submitCustomerOrderSafe<TPayload, TResult>(
  isSubmittingRef: { current: boolean },
  rpcFn: (payload: TPayload & { client_request_id: string }) => Promise<TResult>,
  payload: TPayload,
  requestId: string
): Promise<{ ok: true; data: TResult } | { ok: false; reason: 'duplicate' | 'error'; error?: unknown }> {
  if (isSubmittingRef.current) {
    return { ok: false, reason: 'duplicate' };
  }
  isSubmittingRef.current = true;
  try {
    const data = await rpcFn({ ...payload, client_request_id: requestId });
    return { ok: true, data };
  } catch (error) {
    return { ok: false, reason: 'error', error };
  } finally {
    isSubmittingRef.current = false;
  }
}

export function getIstDateKey(dateInput: string | Date = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export interface EarningEntry {
  id: string;
  amount: number;
  createdAt: string;
  channel: 'online' | 'offline';
  settledOnlineOrderId?: string | null;
}

export function calculateIstEarnings(entries: EarningEntry[], now = new Date()) {
  const todayKey = getIstDateKey(now);
  const monthPrefix = todayKey.slice(0, 7);

  const settledOfflineIds = new Set(
    entries
      .filter((e) => e.channel === 'online' && e.settledOnlineOrderId)
      .map((e) => e.settledOnlineOrderId as string)
  );

  let dailyTotal = 0;
  let monthlyTotal = 0;
  let onlineToday = 0;
  let offlineToday = 0;

  for (const entry of entries) {
    if (entry.channel === 'offline' && settledOfflineIds.has(entry.id)) {
      continue;
    }
    const dayKey = getIstDateKey(entry.createdAt);
    if (dayKey === todayKey) {
      dailyTotal += entry.amount;
      if (entry.channel === 'online') onlineToday += entry.amount;
      else offlineToday += entry.amount;
    }
    if (dayKey.startsWith(monthPrefix)) {
      monthlyTotal += entry.amount;
    }
  }

  return { dailyTotal, monthlyTotal, onlineToday, offlineToday, todayKey };
}

export function pruneHiddenSelections(
  selectedIds: Set<string>,
  visibleOrderIds: Set<string>
): Set<string> {
  const next = new Set<string>();
  for (const id of selectedIds) {
    if (visibleOrderIds.has(id)) {
      next.add(id);
    }
  }
  return next;
}

export function createAudioAlertController() {
  let unlocked = false;

  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
      }
    } catch {
      // Ignore audio context errors on restricted devices
    }
  };

  const playChime = () => {
    if (!unlocked) return false;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
      return true;
    } catch {
      return false;
    }
  };

  return {
    unlock,
    playChime,
    isUnlocked: () => unlocked,
  };
}

