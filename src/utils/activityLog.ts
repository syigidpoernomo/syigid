export type LocalActivityCategory =
  | 'OUTBOUND'
  | 'SHIPMENT'
  | 'RECEIPT'
  | 'POD_PHOTO'
  | 'STATUS_PIN'
  | 'APPEARANCE'
  | 'SYSTEM';

export interface LocalActivityEntry {
  id: string;
  timestamp: string;
  category: LocalActivityCategory;
  title: string;
  detail: string;
  actorName: string;
  actorRole: string;
  refNo?: string;
}

const STORAGE_KEY = 'kartustok_activity_log_v1';
const MAX_ENTRIES = 250;

export function loadLocalActivityLogs(): LocalActivityEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function appendLocalActivityLog(
  entry: Omit<LocalActivityEntry, 'id' | 'timestamp'>
): LocalActivityEntry[] {
  const nextItem: LocalActivityEntry = {
    ...entry,
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };
  const current = loadLocalActivityLogs();
  const updated = [nextItem, ...current].slice(0, MAX_ENTRIES);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors in restricted browsers
  }
  return updated;
}

export function clearLocalActivityLogs(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
