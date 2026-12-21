import type {
  CardCatalog,
  Clock,
  SpendingScenario,
  StorageAdapter,
} from './types';
import { merchantToScenario } from './scenarios';

export const PINNED_SCENARIOS_STORAGE_KEY = 'whichcard:pinned-scenarios';
export const SEARCH_HISTORY_STORAGE_KEY = 'whichcard:search-history';
export const MAX_SEARCH_HISTORY = 10;

export interface SearchHistoryEntry {
  scenarioId: string;
  merchantId?: string;
  label: string;
  searchedAt: string;
}

export interface PinnedScenarioEntry {
  scenarioId: string;
  merchantId?: string;
  label: string;
  pinnedAt: string;
}

function getScenarioKey(input: { scenarioId?: string; id?: string; merchantId?: string }): string {
  return input.merchantId ? `merchant:${input.merchantId}` : `scenario:${input.scenarioId ?? input.id ?? ''}`;
}

function toTimestamp(clock?: Clock): string {
  return (clock ? clock.now() : new Date()).toISOString();
}

export function loadPinnedScenarios(storage: StorageAdapter): PinnedScenarioEntry[] {
  const raw = storage.getItem(PINNED_SCENARIOS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const items = (parsed as { items?: unknown }).items;
    if (!Array.isArray(items)) return [];
    const seen = new Set<string>();
    const result: PinnedScenarioEntry[] = [];
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Partial<PinnedScenarioEntry>;
      if (typeof entry.scenarioId !== 'string' || !entry.scenarioId.trim()) continue;
      if (typeof entry.label !== 'string' || !entry.label.trim()) continue;
      const key = getScenarioKey({
        scenarioId: entry.scenarioId,
        merchantId: typeof entry.merchantId === 'string' ? entry.merchantId : undefined,
      });
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        scenarioId: entry.scenarioId,
        ...(typeof entry.merchantId === 'string' && entry.merchantId.trim()
          ? { merchantId: entry.merchantId }
          : {}),
        label: entry.label,
        pinnedAt: typeof entry.pinnedAt === 'string' ? entry.pinnedAt : '',
      });
    }
    return result;
  } catch {
    return [];
  }
}

export function savePinnedScenarios(
  storage: StorageAdapter,
  items: PinnedScenarioEntry[],
): void {
  storage.setItem(
    PINNED_SCENARIOS_STORAGE_KEY,
    JSON.stringify({ version: 1, items }),
  );
}

export function togglePinnedScenario(
  current: PinnedScenarioEntry[],
  scenario: SpendingScenario,
  clock?: Clock,
): PinnedScenarioEntry[] {
  const targetKey = getScenarioKey({
    id: scenario.id,
    merchantId: scenario.merchantId,
  });
  const exists = current.some((entry) => getScenarioKey(entry) === targetKey);
  if (exists) {
    return current.filter((entry) => getScenarioKey(entry) !== targetKey);
  }
  const newEntry: PinnedScenarioEntry = {
    scenarioId: scenario.id,
    ...(scenario.merchantId ? { merchantId: scenario.merchantId } : {}),
    label: scenario.label,
    pinnedAt: toTimestamp(clock),
  };
  return [newEntry, ...current];
}

export function isScenarioPinned(
  pinned: PinnedScenarioEntry[],
  scenario: SpendingScenario | undefined,
): boolean {
  if (!scenario) return false;
  const targetKey = getScenarioKey({
    id: scenario.id,
    merchantId: scenario.merchantId,
  });
  return pinned.some((entry) => getScenarioKey(entry) === targetKey);
}

export function loadSearchHistory(storage: StorageAdapter): SearchHistoryEntry[] {
  const raw = storage.getItem(SEARCH_HISTORY_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const items = (parsed as { items?: unknown }).items;
    if (!Array.isArray(items)) return [];
    const seen = new Set<string>();
    const result: SearchHistoryEntry[] = [];
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Partial<SearchHistoryEntry>;
      if (typeof entry.scenarioId !== 'string' || !entry.scenarioId.trim()) continue;
      if (typeof entry.label !== 'string' || !entry.label.trim()) continue;
      const key = getScenarioKey({
        scenarioId: entry.scenarioId,
        merchantId: typeof entry.merchantId === 'string' ? entry.merchantId : undefined,
      });
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        scenarioId: entry.scenarioId,
        ...(typeof entry.merchantId === 'string' && entry.merchantId.trim()
          ? { merchantId: entry.merchantId }
          : {}),
        label: entry.label,
        searchedAt: typeof entry.searchedAt === 'string' ? entry.searchedAt : '',
      });
      if (result.length >= MAX_SEARCH_HISTORY) break;
    }
    return result;
  } catch {
    return [];
  }
}

export function saveSearchHistory(
  storage: StorageAdapter,
  items: SearchHistoryEntry[],
): void {
  storage.setItem(
    SEARCH_HISTORY_STORAGE_KEY,
    JSON.stringify({ version: 1, items: items.slice(0, MAX_SEARCH_HISTORY) }),
  );
}

export function recordSearchHistory(
  current: SearchHistoryEntry[],
  scenario: SpendingScenario,
  clock?: Clock,
  maxItems = MAX_SEARCH_HISTORY,
): SearchHistoryEntry[] {
  const targetKey = getScenarioKey({
    id: scenario.id,
    merchantId: scenario.merchantId,
  });
  const nextEntry: SearchHistoryEntry = {
    scenarioId: scenario.id,
    ...(scenario.merchantId ? { merchantId: scenario.merchantId } : {}),
    label: scenario.label,
    searchedAt: toTimestamp(clock),
  };
  const deduped = current.filter((entry) => getScenarioKey(entry) !== targetKey);
  return [nextEntry, ...deduped].slice(0, maxItems);
}

export function resolveScenarioFromEntry(
  catalog: CardCatalog,
  entry: { scenarioId: string; merchantId?: string },
): SpendingScenario | undefined {
  if (entry.merchantId) {
    const merchant = catalog.merchants?.find((m) => m.id === entry.merchantId);
    if (merchant) return merchantToScenario(merchant);
  }
  return catalog.scenarios.find((s) => s.id === entry.scenarioId);
}
