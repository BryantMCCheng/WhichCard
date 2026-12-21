import type {
  CardCatalog,
  CurrencyValuationEntry,
  RewardCurrency,
  StorageAdapter,
} from './types';

export const VALUATIONS_STORAGE_KEY = 'whichcard:valuations';
const VALUATIONS_SCHEMA_VERSION = 1;
const VALUE_EPSILON = 1e-9;

function isValidValuation(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function getFallbackCurrency(currencyId: string): RewardCurrency {
  if (currencyId === 'miles') {
    return {
      id: currencyId,
      name: '航空哩程',
      defaultTwdValue: 0.4,
      unitLabel: '哩',
    };
  }
  return {
    id: currencyId,
    name: currencyId,
    defaultTwdValue: 1,
    unitLabel: currencyId === 'cashback' ? '元' : '點',
  };
}

export function loadCurrencyValuations(
  storage: StorageAdapter,
): Record<string, number> {
  const raw = storage.getItem(VALUATIONS_STORAGE_KEY);
  if (!raw) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const record = parsed as Record<string, unknown>;
    if (record.version !== VALUATIONS_SCHEMA_VERSION) {
      return {};
    }

    const rawValuations = record.valuations;
    if (
      !rawValuations ||
      typeof rawValuations !== 'object' ||
      Array.isArray(rawValuations)
    ) {
      return {};
    }

    const sanitized: Record<string, number> = {};
    for (const [currencyId, value] of Object.entries(
      rawValuations as Record<string, unknown>,
    )) {
      if (isValidValuation(value)) {
        sanitized[currencyId] = value;
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function saveCurrencyValuations(
  storage: StorageAdapter,
  valuations: Record<string, number>,
): void {
  const sanitized: Record<string, number> = {};
  for (const [currencyId, value] of Object.entries(valuations)) {
    if (isValidValuation(value)) {
      sanitized[currencyId] = value;
    }
  }
  storage.setItem(
    VALUATIONS_STORAGE_KEY,
    JSON.stringify({
      version: VALUATIONS_SCHEMA_VERSION,
      valuations: sanitized,
    }),
  );
}

export function setCurrencyValuation(
  current: Record<string, number>,
  currencyId: string,
  twdValue: number,
  defaultTwdValue?: number,
): Record<string, number> {
  if (!isValidValuation(twdValue)) {
    return { ...current };
  }

  const next = { ...current };
  if (
    defaultTwdValue !== undefined &&
    Math.abs(twdValue - defaultTwdValue) < VALUE_EPSILON
  ) {
    delete next[currencyId];
    return next;
  }

  next[currencyId] = twdValue;
  return next;
}

export function listCurrencyValuations(
  catalog: CardCatalog,
  overrides?: Record<string, number>,
): CurrencyValuationEntry[] {
  const currencyMap = new Map<string, RewardCurrency>();
  for (const currency of catalog.currencies) {
    currencyMap.set(currency.id, currency);
  }
  for (const card of catalog.cards) {
    for (const rule of card.rules) {
      if (!currencyMap.has(rule.currencyId)) {
        currencyMap.set(rule.currencyId, getFallbackCurrency(rule.currencyId));
      }
    }
  }

  const entries: CurrencyValuationEntry[] = [];
  for (const currency of currencyMap.values()) {
    const custom = overrides?.[currency.id];
    const hasCustom = isValidValuation(custom);
    const twdValue = hasCustom ? custom : currency.defaultTwdValue;
    const isCustom =
      hasCustom && Math.abs(custom - currency.defaultTwdValue) >= VALUE_EPSILON;
    entries.push({
      currency,
      twdValue,
      defaultTwdValue: currency.defaultTwdValue,
      isCustom,
    });
  }
  return entries;
}

export function resolveCurrencyValuations(
  catalog: CardCatalog,
  overrides?: Record<string, number>,
): Record<string, number> {
  const resolved: Record<string, number> = {};
  for (const entry of listCurrencyValuations(catalog, overrides)) {
    resolved[entry.currency.id] = entry.twdValue;
  }
  return resolved;
}
