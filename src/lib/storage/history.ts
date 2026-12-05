import type { AuditResult } from '@/lib/types/audit';
import { AuditHistoryArraySchema } from '@/lib/validation/audit-request';

export const AUDIT_HISTORY_STORAGE_KEY = 'adguard.history.v1';
export const MAX_HISTORY_ENTRIES = 20;

function getSafeStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadAuditHistory(): AuditResult[] {
  const storage = getSafeStorage();
  if (!storage) {
    return [];
  }

  try {
    const raw = storage.getItem(AUDIT_HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsedJson: unknown = JSON.parse(raw);
    const validated = AuditHistoryArraySchema.safeParse(parsedJson);
    if (!validated.success) {
      return [];
    }
    return validated.data.slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

function persistHistory(entries: AuditResult[]): AuditResult[] {
  const storage = getSafeStorage();
  const capped = entries.slice(0, MAX_HISTORY_ENTRIES);
  if (!storage) {
    return capped;
  }

  try {
    storage.setItem(AUDIT_HISTORY_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // Gracefully handle QuotaExceededError or private-mode storage restrictions
  }
  return capped;
}

export function saveAuditToHistory(entry: AuditResult): AuditResult[] {
  const current = loadAuditHistory();
  const deduped = current.filter((item) => item.id !== entry.id);
  return persistHistory([entry, ...deduped]);
}

export function removeAuditFromHistory(id: string): AuditResult[] {
  const current = loadAuditHistory();
  return persistHistory(current.filter((item) => item.id !== id));
}

export function clearAuditHistory(): AuditResult[] {
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.removeItem(AUDIT_HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
  return [];
}
