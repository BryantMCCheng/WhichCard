import type {
  CardCatalog,
  CardCatalogStatus,
  CardDefinition,
  CardValidationResult,
  Clock,
  EffectiveCatalogResult,
  RuleOverride,
  RuleOverrideMap,
  StorageAdapter,
} from './types';

export const CUSTOM_CARDS_STORAGE_KEY = 'whichcard:custom-cards';
export const RULE_OVERRIDES_STORAGE_KEY = 'whichcard:rule-overrides';

function isValidCardDefinition(value: unknown): value is CardDefinition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.name === 'string' &&
    Array.isArray(record.supportedPaymentMethods) &&
    Array.isArray(record.rules)
  );
}

export function loadCustomCards(storage: StorageAdapter): CardDefinition[] {
  const raw = storage.getItem(CUSTOM_CARDS_STORAGE_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidCardDefinition);
  } catch {
    return [];
  }
}

export function saveCustomCards(
  storage: StorageAdapter,
  customCards: readonly CardDefinition[],
): void {
  storage.setItem(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(customCards));
}

export function upsertCustomCard(
  customCards: readonly CardDefinition[],
  card: CardDefinition,
): CardDefinition[] {
  const index = customCards.findIndex((existing) => existing.id === card.id);
  if (index === -1) {
    return [...customCards, card];
  }
  return customCards.map((existing, i) => (i === index ? card : existing));
}

export function deleteCustomCard(
  customCards: readonly CardDefinition[],
  cardId: string,
): CardDefinition[] {
  return customCards.filter((existing) => existing.id !== cardId);
}

function isValidRuleOverride(value: unknown): value is RuleOverride {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.cardId === 'string' &&
    record.cardId.length > 0 &&
    typeof record.baseCatalogVersion === 'number' &&
    typeof record.baseCardVersion === 'number' &&
    typeof record.updatedAt === 'string' &&
    isValidCardDefinition(record.card)
  );
}

export function loadRuleOverrides(storage: StorageAdapter): RuleOverrideMap {
  const raw = storage.getItem(RULE_OVERRIDES_STORAGE_KEY);
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: RuleOverrideMap = {};
    for (const [cardId, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (isValidRuleOverride(value)) {
        result[cardId] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveRuleOverrides(
  storage: StorageAdapter,
  overrides: RuleOverrideMap,
): void {
  storage.setItem(RULE_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
}

function toIsoDate(clock?: Clock): string {
  const date = clock ? clock.now() : new Date();
  return date.toISOString().slice(0, 10);
}

export function upsertRuleOverride(
  overrides: RuleOverrideMap,
  builtInCard: CardDefinition,
  builtInCatalogVersion: number,
  overriddenCard: CardDefinition,
  clock?: Clock,
): RuleOverrideMap {
  const baseCardVersion = builtInCard.version ?? builtInCatalogVersion;
  return {
    ...overrides,
    [builtInCard.id]: {
      cardId: builtInCard.id,
      baseCatalogVersion: builtInCatalogVersion,
      baseCardVersion,
      updatedAt: toIsoDate(clock),
      card: {
        ...overriddenCard,
        id: builtInCard.id,
        version: baseCardVersion,
      },
    },
  };
}

export function resetRuleOverride(
  overrides: RuleOverrideMap,
  cardId: string,
): RuleOverrideMap {
  if (!Object.prototype.hasOwnProperty.call(overrides, cardId)) {
    return overrides;
  }
  const next: RuleOverrideMap = { ...overrides };
  delete next[cardId];
  return next;
}

export function validateCardDefinition(
  card: CardDefinition,
): CardValidationResult {
  const errors: string[] = [];

  if (!card.name || card.name.trim().length === 0) {
    errors.push('卡名為必填欄位');
  }

  if (
    card.foreignTransactionFeePercent !== undefined &&
    (!Number.isFinite(card.foreignTransactionFeePercent) ||
      card.foreignTransactionFeePercent < 0)
  ) {
    errors.push('國外交易手續費不得為負數');
  }

  for (let i = 0; i < card.rules.length; i += 1) {
    const rule = card.rules[i];
    if (!rule) {
      continue;
    }
    const trimmedLabel = rule.label.trim();
    const displayLabel = trimmedLabel || `第 ${i + 1} 條規則`;

    if (trimmedLabel.length === 0) {
      errors.push(`${displayLabel}的回饋規則名稱不得為空`);
    }

    const isPerSpendUnit =
      rule.pricingMode === 'per_spend_unit' ||
      (rule.pricingMode === undefined &&
        rule.spendPerUnitTwd !== undefined &&
        (rule.ratePercent === undefined || rule.ratePercent === 0));

    if (isPerSpendUnit) {
      if (
        rule.spendPerUnitTwd === undefined ||
        !Number.isFinite(rule.spendPerUnitTwd) ||
        rule.spendPerUnitTwd <= 0
      ) {
        errors.push(`「${displayLabel}」的每單位消費金額必須大於 0`);
      }
      if (
        rule.ratePercent !== undefined &&
        (!Number.isFinite(rule.ratePercent) || rule.ratePercent < 0)
      ) {
        errors.push(`「${displayLabel}」的回饋率不得為負數`);
      }
    } else if (
      rule.ratePercent === undefined ||
      !Number.isFinite(rule.ratePercent) ||
      rule.ratePercent < 0
    ) {
      errors.push(`「${displayLabel}」的回饋率不得為負數`);
    }

    if (
      rule.rewardCap !== undefined &&
      (!Number.isFinite(rule.rewardCap.amount) || rule.rewardCap.amount < 0)
    ) {
      errors.push(`「${displayLabel}」的回饋上限不得為負數`);
    }

    if (
      rule.minSpendTwd !== undefined &&
      (!Number.isFinite(rule.minSpendTwd) || rule.minSpendTwd < 0)
    ) {
      errors.push(`「${displayLabel}」的單筆低消門檻不得為負數`);
    }

    if (
      rule.validity?.validFrom &&
      rule.validity?.validTo &&
      rule.validity.validFrom > rule.validity.validTo
    ) {
      errors.push(`「${displayLabel}」的規則效期起日不得晚於迄日`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function resolveEffectiveCatalog(
  builtInCatalog: CardCatalog,
  customCards: readonly CardDefinition[],
  ruleOverrides: RuleOverrideMap = {},
): EffectiveCatalogResult {
  const cardStatuses: Record<string, CardCatalogStatus> = {};
  const builtInIds = new Set<string>();
  const mergedCards: CardDefinition[] = [];

  for (const builtInCard of builtInCatalog.cards) {
    builtInIds.add(builtInCard.id);
    const builtInVersion = builtInCard.version ?? builtInCatalog.version;
    const override = ruleOverrides[builtInCard.id];
    if (override) {
      mergedCards.push({ ...override.card, id: builtInCard.id });
      cardStatuses[builtInCard.id] = {
        isCustom: false,
        isOverridden: true,
        hasNewerBuiltInVersion: builtInVersion > override.baseCardVersion,
        builtInVersion,
        baseCardVersion: override.baseCardVersion,
        baseCatalogVersion: override.baseCatalogVersion,
      };
    } else {
      mergedCards.push(builtInCard);
      cardStatuses[builtInCard.id] = {
        isCustom: false,
        isOverridden: false,
        hasNewerBuiltInVersion: false,
        builtInVersion,
      };
    }
  }

  for (const customCard of customCards) {
    if (builtInIds.has(customCard.id)) {
      continue;
    }
    mergedCards.push(customCard);
    cardStatuses[customCard.id] = {
      isCustom: true,
      isOverridden: false,
      hasNewerBuiltInVersion: false,
    };
  }

  return {
    catalog: {
      ...builtInCatalog,
      cards: mergedCards,
    },
    cardStatuses,
  };
}
