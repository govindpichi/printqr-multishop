import type { ColorMode, DuplexMode, PaperSize, PaperType } from './printqrTypes';

export type UploadFileStatus = 'waiting' | 'uploading' | 'uploaded' | 'failed';

export interface DraftFileEntry {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  pageCount?: number;
  status: UploadFileStatus;
  progress: number; // 0-100
  error?: string;
  colorMode: ColorMode;
  duplex: DuplexMode;
  copies: number;
  paperSize: PaperSize;
  paperType: PaperType;
  blob: Blob;
  thumbnailDataUrl?: string;
  updatedAt: number;
}

export interface CustomerDraft {
  draftId: string;
  shopId: string;
  serviceMode: 'print_documents' | 'document_services';
  customerName: string;
  customerPhone: string;
  notes: string;
  language: string;
  files: DraftFileEntry[];
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
}

const DB_NAME = 'printqr_drafts_db';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'draftId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveDraft(draft: CustomerDraft): Promise<void> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ ...draft, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save draft'));
  });
}

export async function loadDraft(draftId: string): Promise<CustomerDraft | null> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(draftId);
    req.onsuccess = () => {
      const record = (req.result as CustomerDraft | undefined) ?? null;
      if (!record) return resolve(null);
      if (Date.now() > record.expiresAt) {
        void deleteDraft(draftId);
        return resolve(null);
      }
      resolve(record);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load draft'));
  });
}

export async function deleteDraft(draftId: string): Promise<void> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(draftId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete draft'));
  });
}

export async function cleanupExpiredDrafts(): Promise<number> {
  const db = await openDraftDb();
  const now = Date.now();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.openCursor();
    let removed = 0;

    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve(removed);
        return;
      }
      const value = cursor.value as CustomerDraft;
      if (!value.expiresAt || now > value.expiresAt) {
        cursor.delete();
        removed += 1;
      }
      cursor.continue();
    };
    req.onerror = () => reject(req.error ?? new Error('Draft cleanup failed'));
  });
}

export function createDraftExpiry(ttlMs = DEFAULT_TTL_MS): number {
  return Date.now() + ttlMs;
}

