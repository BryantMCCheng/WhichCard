import type { Clock, StorageAdapter } from '../domain';

export function createBrowserStorage(): StorageAdapter {
  return {
    getItem(key: string): string | null {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Ignore quota or privacy-mode storage errors
      }
    },
    removeItem(key: string): void {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage errors
      }
    },
  };
}

export function createSystemClock(): Clock {
  return {
    now(): Date {
      return new Date();
    },
  };
}
