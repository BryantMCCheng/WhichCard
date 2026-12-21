import type { Clock, StorageAdapter } from './types';

export function createMemoryStorage(
  initialEntries: Record<string, string> = {},
): StorageAdapter {
  const store = new Map<string, string>(Object.entries(initialEntries));
  return {
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

export function createFixedClock(isoDateOrDate: string | Date): Clock {
  const fixedTime =
    typeof isoDateOrDate === 'string'
      ? new Date(isoDateOrDate).getTime()
      : isoDateOrDate.getTime();
  return {
    now(): Date {
      return new Date(fixedTime);
    },
  };
}

export function toIsoDate(source: Clock | Date = new Date()): string {
  const date = source instanceof Date ? source : source.now();
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toISOString().slice(0, 10);
}
