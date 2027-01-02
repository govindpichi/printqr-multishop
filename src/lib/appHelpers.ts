import type { OrderMode, ServiceKind } from "../core/appTypes";
export const SERVICE_TAG_PREFIX = "[PQ_SVC:";
export const SERVICE_TAG_SUFFIX = "]";
export const SERVICE_KIND_LABELS: Record<ServiceKind, string> = {
  pan: "PAN Card",
  voter: "Aadhaar / Voter",
  passport: "Passport",
  other: "Other",
};

export function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getPublicAppBaseUrl(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const configured = (env?.VITE_PUBLIC_APP_URL || env?.VITE_APP_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (typeof window !== "undefined" && /^https?:$/i.test(window.location.protocol)) {
    return window.location.origin;
  }
  return "https://printqr.app";
}

export function getServiceLabel(kind?: string, fallbackName?: string): string {
  if (!kind) return fallbackName || 'Print Order';
  const normalized = kind.toLowerCase() as ServiceKind;
  return SERVICE_KIND_LABELS[normalized] || kind.toUpperCase();
}

export function encodeCustomerNameForRpc(
  rawName: string,
  mode: OrderMode,
  serviceKind: ServiceKind,
  serviceNote: string
): string {
  const cleanName = rawName.trim();
  if (mode !== 'service') return cleanName;
  const payload = JSON.stringify({
    kind: serviceKind,
    note: serviceNote.trim().slice(0, 120),
    name: cleanName,
  });
  return `${SERVICE_TAG_PREFIX}${payload}${SERVICE_TAG_SUFFIX} ${cleanName}`.trim();
}

export function parseCustomerDisplay(storedName?: string | null): {
  isService: boolean;
  serviceLabel: string;
  serviceNote: string;
  displayName: string;
} {
  const raw = String(storedName ?? '').trim();
  if (!raw) {
    return { isService: false, serviceLabel: '', serviceNote: '', displayName: 'Customer' };
  }
  const match = raw.match(/^\[PQ_SVC:([^\]]+)\]\s*(.*)$/);
  if (!match) {
    return { isService: false, serviceLabel: '', serviceNote: '', displayName: raw };
  }
  const kind = match[1].trim();
  const rest = match[2].trim();
  const noteMatch = rest.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  return {
    isService: true,
    serviceLabel: SERVICE_KIND_LABELS[kind as ServiceKind] || kind || 'Service',
    serviceNote: noteMatch ? noteMatch[2].trim() : '',
    displayName: (noteMatch ? noteMatch[1] : rest) || 'Customer',
  };
}
export function parsePageFilterIndices(rawFilter: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = rawFilter.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const picked = new Set<number>();
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, Number(rangeMatch[1]));
      const end = Math.min(totalPages, Number(rangeMatch[2]));
      if (start <= end) {
        for (let p = start; p <= end; p++) picked.add(p - 1);
      }
      continue;
    }
    const singlePage = Number(token);
    if (Number.isInteger(singlePage) && singlePage >= 1 && singlePage <= totalPages) {
      picked.add(singlePage - 1);
    }
  }
  const sorted = Array.from(picked).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : Array.from({ length: totalPages }, (_, i) => i);
}

export function formatWhatsAppPhone(raw?: string | null): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function pdfBytesToBlob(bytes: Uint8Array): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'application/pdf' });
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
