import type {
  CardCatalog,
  CardDefinition,
  CardValiditySummary,
  Clock,
  StorageAdapter,
  Wallet,
  WalletState,
} from './types';

export const WALLET_STORAGE_KEY = 'whichcard:wallet';

interface PersistedWalletPayload {
  version: 1;
  cardIds: string[];
  initialized: boolean;
}

function deduplicateCardIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of ids) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

export function loadWalletState(storage: StorageAdapter): WalletState {
  const raw = storage.getItem(WALLET_STORAGE_KEY);
  if (!raw) {
    return {
      wallet: { cardIds: [] },
      isInitialized: false,
    };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { wallet: { cardIds: [] }, isInitialized: false };
    }

    const record = parsed as Record<string, unknown>;
    if (record.version !== 1 || !Array.isArray(record.cardIds)) {
      return { wallet: { cardIds: [] }, isInitialized: false };
    }

    const cardIds = deduplicateCardIds(record.cardIds);
    const isInitialized =
      typeof record.initialized === 'boolean' ? record.initialized : true;

    return {
      wallet: { cardIds },
      isInitialized,
    };
  } catch {
    return {
      wallet: { cardIds: [] },
      isInitialized: false,
    };
  }
}

export function saveWalletState(
  storage: StorageAdapter,
  state: WalletState,
): void {
  const payload: PersistedWalletPayload = {
    version: 1,
    cardIds: deduplicateCardIds(state.wallet.cardIds),
    initialized: state.isInitialized,
  };
  storage.setItem(WALLET_STORAGE_KEY, JSON.stringify(payload));
}

export function toggleCardInWallet(wallet: Wallet, cardId: string): Wallet {
  const existing = deduplicateCardIds(wallet.cardIds);
  if (existing.includes(cardId)) {
    return {
      cardIds: existing.filter((id) => id !== cardId),
    };
  }
  return {
    cardIds: [...existing, cardId],
  };
}

export function resolveSampleWallet(
  catalog: CardCatalog,
  preferredCardIds: readonly string[],
): Wallet {
  const availableIds = new Set(catalog.cards.map((card) => card.id));
  const matched = deduplicateCardIds(
    preferredCardIds.filter((id) => availableIds.has(id)),
  );
  if (matched.length > 0) {
    return { cardIds: matched };
  }
  return {
    cardIds: catalog.cards.map((card) => card.id),
  };
}

export function searchCardCatalog(
  catalog: CardCatalog,
  query: string,
): CardDefinition[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return catalog.cards;
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);

  return catalog.cards.filter((card) => {
    const haystack = `${card.issuer} ${card.name} ${card.id}`.toLowerCase();
    const compactHaystack = haystack.replace(/\s+/g, '');
    return tokens.every((token) => {
      const compactToken = token.replace(/\s+/g, '');
      return (
        haystack.includes(token) || compactHaystack.includes(compactToken)
      );
    });
  });
}

function toIsoDateString(clock: Clock): string {
  return clock.now().toISOString().slice(0, 10);
}

export function summarizeCardRuleValidity(
  card: CardDefinition,
  clock?: Clock,
): CardValiditySummary {
  const startDates: string[] = [];
  const endDates: string[] = [];

  for (const rule of card.rules) {
    if (rule.validity?.validFrom) {
      startDates.push(rule.validity.validFrom);
    }
    if (rule.validity?.validTo) {
      endDates.push(rule.validity.validTo);
    }
  }

  startDates.sort();
  endDates.sort();

  const earliestValidFrom = startDates[0];
  const earliestValidTo = endDates[0];
  const latestValidTo = endDates[endDates.length - 1];

  const todayIso = clock ? toIsoDateString(clock) : undefined;
  const hasExpiredRule = Boolean(
    todayIso && endDates.some((endDate) => endDate < todayIso),
  );

  let summaryText = '未設定效期';
  if (earliestValidTo && latestValidTo) {
    if (earliestValidTo === latestValidTo) {
      summaryText = earliestValidFrom
        ? `${earliestValidFrom} ~ ${earliestValidTo}`
        : `至 ${earliestValidTo}`;
    } else {
      summaryText = `最早至 ${earliestValidTo}（最晚至 ${latestValidTo}）`;
    }
  } else if (earliestValidFrom) {
    summaryText = `${earliestValidFrom} 起`;
  }

  return {
    summaryText,
    earliestValidFrom,
    earliestValidTo,
    latestValidTo,
    hasExpiredRule,
  };
}
