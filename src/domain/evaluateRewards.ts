import { resolveCardQualifications } from './qualifications';
import type {
  CardDefinition,
  EvaluateRewardsInput,
  EvaluateRewardsResult,
  ForeignTransactionFeeInfo,
  MerchantPaymentAcceptance,
  PaymentCombo,
  PaymentMethod,
  RewardCurrency,
  RewardRule,
  SpendChannel,
  SpendingScenario,
  SwitchablePlan,
} from './types';

const DEFAULT_FOREIGN_TRANSACTION_FEE_PERCENT = 1.5;

const DEFAULT_FOREIGN_FEE_WAIVED_PAYMENT_METHODS: readonly PaymentMethod[] = [
  'jkopay',
  'pxpay',
];

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function toUtcDateString(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toISOString().slice(0, 10);
}

function isRuleExpired(rule: RewardRule, currentIsoDate: string): boolean {
  const validTo = rule.validity?.validTo;
  if (!validTo || !currentIsoDate) {
    return false;
  }
  if (ISO_DATE_PATTERN.test(validTo)) {
    return currentIsoDate > validTo;
  }
  const parsed = new Date(validTo);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return currentIsoDate > parsed.toISOString().slice(0, 10);
}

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
  activePlanId: string | undefined,
  activeQualifications: ReadonlySet<string>,
): boolean {
  if (rule.planId && rule.planId !== activePlanId) {
    return false;
  }
  if (
    rule.requiredQualificationIds &&
    rule.requiredQualificationIds.length > 0 &&
    !rule.requiredQualificationIds.every((id) => activeQualifications.has(id))
  ) {
    return false;
  }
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

function getCardSwitchablePlans(card: CardDefinition): SwitchablePlan[] {
  const planMap = new Map<string, SwitchablePlan>();
  for (const plan of card.switchablePlans ?? []) {
    planMap.set(plan.id, plan);
  }
  for (const rule of card.rules) {
    if (rule.planId && !planMap.has(rule.planId)) {
      planMap.set(rule.planId, { id: rule.planId, name: rule.planId });
    }
  }
  return Array.from(planMap.values());
}

function resolveForeignTransactionFee(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  scenario: SpendingScenario,
  primaryRule: RewardRule | undefined,
  matchedRules: readonly RewardRule[],
): ForeignTransactionFeeInfo | undefined {
  if (scenario.region !== 'foreign') {
    return undefined;
  }

  let ratePercent: number;
  if (primaryRule?.foreignTransactionFeePercent !== undefined) {
    ratePercent = primaryRule.foreignTransactionFeePercent;
  } else {
    const ruleOverride = matchedRules.find(
      (r) => r.foreignTransactionFeePercent !== undefined,
    );
    if (ruleOverride?.foreignTransactionFeePercent !== undefined) {
      ratePercent = ruleOverride.foreignTransactionFeePercent;
    } else {
      const waivedMethods =
        card.foreignFeeWaivedPaymentMethods ??
        DEFAULT_FOREIGN_FEE_WAIVED_PAYMENT_METHODS;
      if (waivedMethods.includes(paymentMethod)) {
        ratePercent = 0;
      } else {
        ratePercent =
          card.foreignTransactionFeePercent ??
          DEFAULT_FOREIGN_TRANSACTION_FEE_PERCENT;
      }
    }
  }

  const normalizedRate = Math.max(0, roundRate(ratePercent));
  return {
    waived: normalizedRate === 0,
    ratePercent: normalizedRate,
  };
}

function compareCombos(a: PaymentCombo, b: PaymentCombo): number {
  if (b.effectiveReturnRate !== a.effectiveReturnRate) {
    return b.effectiveReturnRate - a.effectiveReturnRate;
  }
  const aRequiresPlan = a.switchablePlanId ? 1 : 0;
  const bRequiresPlan = b.switchablePlanId ? 1 : 0;
  if (aRequiresPlan !== bRequiresPlan) {
    return aRequiresPlan - bRequiresPlan;
  }
  const aForeignFee = a.foreignTransactionFee?.ratePercent ?? 0;
  const bForeignFee = b.foreignTransactionFee?.ratePercent ?? 0;
  if (aForeignFee !== bForeignFee) {
    return aForeignFee - bForeignFee;
  }
  return 0;
}

function comparePaymentCombos(a: PaymentCombo, b: PaymentCombo): number {
  const cmp = compareCombos(a, b);
  if (cmp !== 0) {
    return cmp;
  }
  return a.cardId.localeCompare(b.cardId);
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

function evaluateCardPaymentMethodForPlan(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  scenario: SpendingScenario,
  currencyMap: Map<string, RewardCurrency>,
  activePlan: SwitchablePlan | undefined,
  activeQualifications: ReadonlySet<string>,
  currentIsoDate: string,
  valuations?: Record<string, number>,
): PaymentCombo | null {
  const rawMatched = card.rules.filter((rule) =>
    matchesRule(
      rule,
      scenario,
      paymentMethod,
      activePlan?.id,
      activeQualifications,
    ),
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
    const foreignTransactionFee = resolveForeignTransactionFee(
      card,
      paymentMethod,
      scenario,
      fallbackRule,
      [],
    );
    const excludedCombo: PaymentCombo = {
      cardId: card.id,
      cardName: card.name,
      issuer: card.issuer,
      paymentMethod,
      effectiveReturnRate: 0,
      currencyId: fallbackCurrencyId,
      currencyName: fallbackCurrency?.name ?? fallbackCurrencyId,
      matchedRuleIds: [],
      generalSpendExcluded: true,
      hasExpiredRules: false,
      expiredRuleIds: [],
    };
    if (foreignTransactionFee) {
      excludedCombo.foreignTransactionFee = foreignTransactionFee;
    }
    return excludedCombo;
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
    if (candidateEff !== bestEff) {
      return candidateEff > bestEff ? candidate : best;
    }
    return best.planId && !candidate.planId ? candidate : best;
  }, null);

  const bestBaseEffective = bestBase
    ? bestBase.ratePercent *
      getCurrencyTwdValue(bestBase.currencyId, currencyMap, valuations)
    : 0;

  let bestEffectiveRate = bestBaseEffective;
  let primaryRule: RewardRule | null = bestBase;
  let matchedRules: RewardRule[] = bestBase ? [bestBase] : [];

  for (const bonus of bonusRules) {
    const bonusEffective =
      bonus.ratePercent *
      getCurrencyTwdValue(bonus.currencyId, currencyMap, valuations);
    const mode = bonus.bonusMode ?? 'additive';

    if (mode === 'replace') {
      if (bonusEffective > bestEffectiveRate) {
        bestEffectiveRate = bonusEffective;
        primaryRule = bonus;
        matchedRules = [bonus];
      }
    } else {
      const combined = bestBaseEffective + bonusEffective;
      if (combined > bestEffectiveRate) {
        bestEffectiveRate = combined;
        primaryRule = bonus;
        matchedRules = bestBase ? [bestBase, bonus] : [bonus];
      }
    }
  }

  if (!primaryRule) {
    return null;
  }

  const usesActivePlan =
    activePlan !== undefined &&
    matchedRules.some((rule) => rule.planId === activePlan.id);

  const foreignTransactionFee = resolveForeignTransactionFee(
    card,
    paymentMethod,
    scenario,
    primaryRule,
    matchedRules,
  );

  const expiredRuleIds = matchedRules
    .filter((rule) => isRuleExpired(rule, currentIsoDate))
    .map((rule) => rule.id);

  const currency = currencyMap.get(primaryRule.currencyId);
  const combo: PaymentCombo = {
    cardId: card.id,
    cardName: card.name,
    issuer: card.issuer,
    paymentMethod,
    effectiveReturnRate: roundRate(bestEffectiveRate),
    currencyId: primaryRule.currencyId,
    currencyName: currency?.name ?? primaryRule.currencyId,
    matchedRuleIds: matchedRules.map((rule) => rule.id),
    hasExpiredRules: expiredRuleIds.length > 0,
    expiredRuleIds,
  };

  if (usesActivePlan && activePlan) {
    combo.switchablePlanId = activePlan.id;
    combo.switchablePlanName = activePlan.name;
  }

  if (foreignTransactionFee) {
    combo.foreignTransactionFee = foreignTransactionFee;
  }

  return combo;
}

function evaluateCardPaymentMethod(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  scenario: SpendingScenario,
  currencyMap: Map<string, RewardCurrency>,
  activeQualifications: ReadonlySet<string>,
  currentIsoDate: string,
  valuations?: Record<string, number>,
): PaymentCombo | null {
  const plans = getCardSwitchablePlans(card);
  const candidates: Array<SwitchablePlan | undefined> = [undefined, ...plans];

  let bestCombo: PaymentCombo | null = null;
  for (const plan of candidates) {
    const candidate = evaluateCardPaymentMethodForPlan(
      card,
      paymentMethod,
      scenario,
      currencyMap,
      plan,
      activeQualifications,
      currentIsoDate,
      valuations,
    );
    if (!candidate) {
      continue;
    }
    if (!bestCombo || compareCombos(candidate, bestCombo) < 0) {
      bestCombo = candidate;
    }
  }

  return bestCombo;
}

export function evaluateRewards(
  input: EvaluateRewardsInput,
): EvaluateRewardsResult {
  const {
    scenario,
    catalog,
    wallet,
    valuations,
    clock,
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
  const currentIsoDate = toUtcDateString(clock ? clock.now() : new Date());
  const currencyMap = new Map<string, RewardCurrency>(
    catalog.currencies.map((currency) => [currency.id, currency]),
  );

  const ownedBestPerCard: PaymentCombo[] = [];
  const unownedBestPerCard: PaymentCombo[] = [];

  for (const card of catalog.cards) {
    const activeQualifications = new Set(
      resolveCardQualifications(card, wallet.cardQualifications),
    );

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
        activeQualifications,
        currentIsoDate,
        valuations,
      );
      if (!candidate) {
        continue;
      }
      if (!bestForCard || compareCombos(candidate, bestForCard) < 0) {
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
