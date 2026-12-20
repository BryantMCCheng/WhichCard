import type {
  CardDefinition,
  EvaluateRewardsInput,
  EvaluateRewardsResult,
  MerchantPaymentAcceptance,
  PaymentCombo,
  PaymentMethod,
  RewardCurrency,
  RewardRule,
  SpendChannel,
  SpendingScenario,
} from './types';

const PAYMENT_METHOD_CHANNELS: Record<PaymentMethod, readonly SpendChannel[]> = {
  physical_card: ['in_person'],
  online_card: ['online'],
  apple_pay: ['in_person', 'online'],
  google_pay: ['in_person', 'online'],
  line_pay: ['in_person', 'online'],
  jkopay: ['in_person', 'online'],
  pxpay: ['in_person'],
};

const PHYSICAL_TERMINAL_PAYMENT_METHODS: ReadonlySet<PaymentMethod> = new Set([
  'physical_card',
  'apple_pay',
  'google_pay',
]);

function roundRate(rate: number): number {
  return Math.round(rate * 10000) / 10000;
}

function isPaymentMethodCompatible(
  paymentMethod: PaymentMethod,
  channel: SpendChannel,
): boolean {
  return PAYMENT_METHOD_CHANNELS[paymentMethod].includes(channel);
}

function isAcceptedByMerchant(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  acceptance?: MerchantPaymentAcceptance,
): boolean {
  if (!acceptance) {
    return true;
  }
  if (
    acceptance.acceptedPaymentMethods &&
    !acceptance.acceptedPaymentMethods.includes(paymentMethod)
  ) {
    return false;
  }
  if (
    acceptance.acceptedCardIds &&
    !acceptance.acceptedCardIds.includes(card.id)
  ) {
    return false;
  }
  if (
    acceptance.acceptedIssuers &&
    !acceptance.acceptedIssuers.includes(card.issuer)
  ) {
    return false;
  }
  if (
    acceptance.acceptedPhysicalIssuers &&
    PHYSICAL_TERMINAL_PAYMENT_METHODS.has(paymentMethod) &&
    !acceptance.acceptedPhysicalIssuers.includes(card.issuer)
  ) {
    return false;
  }
  return true;
}

function matchesRule(
  rule: RewardRule,
  scenario: SpendingScenario,
  paymentMethod: PaymentMethod,
): boolean {
  if (
    rule.excludedMerchantIds &&
    scenario.merchantId &&
    rule.excludedMerchantIds.includes(scenario.merchantId)
  ) {
    return false;
  }
  if (
    rule.excludedCategories &&
    rule.excludedCategories.includes(scenario.category)
  ) {
    return false;
  }
  if (rule.merchantIds) {
    if (!scenario.merchantId || !rule.merchantIds.includes(scenario.merchantId)) {
      return false;
    }
  }
  if (rule.categories && !rule.categories.includes(scenario.category)) {
    return false;
  }
  if (rule.regions && !rule.regions.includes(scenario.region)) {
    return false;
  }
  if (rule.channels && !rule.channels.includes(scenario.channel)) {
    return false;
  }
  if (rule.paymentMethods && !rule.paymentMethods.includes(paymentMethod)) {
    return false;
  }
  return true;
}

function getCurrencyTwdValue(
  currencyId: string,
  currencyMap: Map<string, RewardCurrency>,
  valuations?: Record<string, number>,
): number {
  if (valuations && valuations[currencyId] !== undefined) {
    return valuations[currencyId];
  }
  return currencyMap.get(currencyId)?.defaultTwdValue ?? 1;
}

function isGeneralSpendExcludedForPayment(
  scenario: SpendingScenario,
  paymentMethod: PaymentMethod,
): boolean {
  const exclusion = scenario.generalSpendExclusion;
  if (!exclusion) {
    return false;
  }
  if (!exclusion.paymentMethods || exclusion.paymentMethods.length === 0) {
    return true;
  }
  return exclusion.paymentMethods.includes(paymentMethod);
}

function isDedicatedRuleForExcludedSpend(
  rule: RewardRule,
  scenario: SpendingScenario,
): boolean {
  if (rule.appliesToExcludedSpend) {
    return true;
  }
  if (
    rule.merchantIds &&
    scenario.merchantId &&
    rule.merchantIds.includes(scenario.merchantId)
  ) {
    return true;
  }
  if (
    rule.categories &&
    scenario.category !== 'general' &&
    rule.categories.includes(scenario.category)
  ) {
    return true;
  }
  return false;
}

function evaluateCardPaymentMethod(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  scenario: SpendingScenario,
  currencyMap: Map<string, RewardCurrency>,
  valuations?: Record<string, number>,
): PaymentCombo | null {
  const rawMatched = card.rules.filter((rule) =>
    matchesRule(rule, scenario, paymentMethod),
  );
  if (rawMatched.length === 0) {
    return null;
  }

  const excludedFromGeneralSpend = isGeneralSpendExcludedForPayment(
    scenario,
    paymentMethod,
  );
  const matched = excludedFromGeneralSpend
    ? rawMatched.filter((rule) =>
        isDedicatedRuleForExcludedSpend(rule, scenario),
      )
    : rawMatched;

  if (matched.length === 0) {
    if (!excludedFromGeneralSpend) {
      return null;
    }
    const fallbackRule = rawMatched[0];
    const fallbackCurrencyId = fallbackRule?.currencyId ?? 'cashback';
    const fallbackCurrency = currencyMap.get(fallbackCurrencyId);
    return {
      cardId: card.id,
      cardName: card.name,
      issuer: card.issuer,
      paymentMethod,
      effectiveReturnRate: 0,
      currencyId: fallbackCurrencyId,
      currencyName: fallbackCurrency?.name ?? fallbackCurrencyId,
      matchedRuleIds: [],
      generalSpendExcluded: true,
    };
  }

  const baseRules = matched.filter((rule) => rule.layer === 'base');
  const bonusRules = matched.filter((rule) => rule.layer === 'bonus');

  const bestBase = baseRules.reduce<RewardRule | null>((best, candidate) => {
    const candidateEff =
      candidate.ratePercent *
      getCurrencyTwdValue(candidate.currencyId, currencyMap, valuations);
    if (!best) return candidate;
    const bestEff =
      best.ratePercent *
      getCurrencyTwdValue(best.currencyId, currencyMap, valuations);
    return candidateEff > bestEff ? candidate : best;
  }, null);

  const bestBaseEffective = bestBase
    ? bestBase.ratePercent *
      getCurrencyTwdValue(bestBase.currencyId, currencyMap, valuations)
    : 0;

  let bestEffectiveRate = bestBaseEffective;
  let primaryRule: RewardRule | null = bestBase;
  let matchedRuleIds: string[] = bestBase ? [bestBase.id] : [];

  for (const bonus of bonusRules) {
    const bonusEffective =
      bonus.ratePercent *
      getCurrencyTwdValue(bonus.currencyId, currencyMap, valuations);
    const mode = bonus.bonusMode ?? 'additive';

    if (mode === 'replace') {
      if (bonusEffective > bestEffectiveRate) {
        bestEffectiveRate = bonusEffective;
        primaryRule = bonus;
        matchedRuleIds = [bonus.id];
      }
    } else {
      const combined = bestBaseEffective + bonusEffective;
      if (combined > bestEffectiveRate) {
        bestEffectiveRate = combined;
        primaryRule = bonus;
        matchedRuleIds = bestBase ? [bestBase.id, bonus.id] : [bonus.id];
      }
    }
  }

  if (!primaryRule) {
    return null;
  }

  const currency = currencyMap.get(primaryRule.currencyId);
  return {
    cardId: card.id,
    cardName: card.name,
    issuer: card.issuer,
    paymentMethod,
    effectiveReturnRate: roundRate(bestEffectiveRate),
    currencyId: primaryRule.currencyId,
    currencyName: currency?.name ?? primaryRule.currencyId,
    matchedRuleIds,
  };
}

function comparePaymentCombos(a: PaymentCombo, b: PaymentCombo): number {
  if (b.effectiveReturnRate !== a.effectiveReturnRate) {
    return b.effectiveReturnRate - a.effectiveReturnRate;
  }
  return a.cardId.localeCompare(b.cardId);
}

export function evaluateRewards(
  input: EvaluateRewardsInput,
): EvaluateRewardsResult {
  const {
    scenario,
    catalog,
    wallet,
    valuations,
    topN = 3,
    paymentMethodFilter,
  } = input;
  const resolvedMerchant = scenario.merchantId
    ? catalog.merchants?.find((m) => m.id === scenario.merchantId)
    : undefined;
  const effectiveScenario: SpendingScenario = resolvedMerchant
    ? {
        ...scenario,
        category: scenario.category ?? resolvedMerchant.category,
        paymentAcceptance:
          scenario.paymentAcceptance ?? resolvedMerchant.paymentAcceptance,
        generalSpendExclusion:
          scenario.generalSpendExclusion ??
          resolvedMerchant.generalSpendExclusion,
      }
    : scenario;

  const walletIdSet = new Set(wallet.cardIds);
  const currencyMap = new Map<string, RewardCurrency>(
    catalog.currencies.map((currency) => [currency.id, currency]),
  );

  const ownedBestPerCard: PaymentCombo[] = [];
  const unownedBestPerCard: PaymentCombo[] = [];

  for (const card of catalog.cards) {
    let bestForCard: PaymentCombo | null = null;
    for (const paymentMethod of card.supportedPaymentMethods) {
      if (paymentMethodFilter && paymentMethod !== paymentMethodFilter) {
        continue;
      }
      if (!isPaymentMethodCompatible(paymentMethod, effectiveScenario.channel)) {
        continue;
      }
      if (
        !isAcceptedByMerchant(
          card,
          paymentMethod,
          effectiveScenario.paymentAcceptance,
        )
      ) {
        continue;
      }
      const candidate = evaluateCardPaymentMethod(
        card,
        paymentMethod,
        effectiveScenario,
        currencyMap,
        valuations,
      );
      if (!candidate) {
        continue;
      }
      if (
        !bestForCard ||
        candidate.effectiveReturnRate > bestForCard.effectiveReturnRate
      ) {
        bestForCard = candidate;
      }
    }

    if (bestForCard) {
      if (walletIdSet.has(card.id)) {
        ownedBestPerCard.push(bestForCard);
      } else {
        unownedBestPerCard.push(bestForCard);
      }
    }
  }

  const sortedOwned = ownedBestPerCard.sort(comparePaymentCombos);
  const sortedUnowned = unownedBestPerCard.sort(comparePaymentCombos);

  return {
    scenario: effectiveScenario,
    topCombos: sortedOwned.slice(0, topN),
    unownedBestCombo: sortedUnowned[0] ?? null,
    ...(resolvedMerchant ? { resolvedMerchant } : {}),
    ...(effectiveScenario.paymentAcceptance
      ? { paymentAcceptance: effectiveScenario.paymentAcceptance }
      : {}),
    ...(effectiveScenario.generalSpendExclusion
      ? { generalSpendExclusion: effectiveScenario.generalSpendExclusion }
      : {}),
  };
}
