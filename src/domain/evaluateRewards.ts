import type {
  AlternativePaymentCombo,
  CardDefinition,
  EvaluateRewardsInput,
  EvaluateRewardsResult,
  MerchantPaymentAcceptance,
  PaymentCombo,
  PaymentMethod,
  RewardCurrency,
  RewardRule,
  RuleBreakdown,
  SpendChannel,
  SpendingScenario,
  UnmetMinSpendRule,
} from './types';

const DEFAULT_EXCLUSIVE_GROUP = '__default__';
const DEFAULT_FOREIGN_TRANSACTION_FEE_PERCENT = 1.5;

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

function roundTwd(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function roundUnits(units: number): number {
  return Math.round(units * 100) / 100;
}

function getSpendCeilingTwd(rule: RewardRule): number | null {
  if (!rule.rewardCap || rule.ratePercent <= 0) {
    return null;
  }
  const capAmount = Math.max(0, rule.rewardCap.amount);
  return roundTwd((capAmount * 100) / rule.ratePercent);
}

function ceilingForCompare(ceiling: number | null): number {
  return ceiling === null ? Number.POSITIVE_INFINITY : ceiling;
}

function computeComboSpendCeiling(breakdowns: RuleBreakdown[]): number | null {
  let minCeiling: number | null = null;
  for (const b of breakdowns) {
    if (b.isOverflowFromReplace) {
      continue;
    }
    if (b.spendCeilingTwd !== null) {
      if (minCeiling === null || b.spendCeilingTwd < minCeiling) {
        minCeiling = b.spendCeilingTwd;
      }
    }
  }
  return minCeiling;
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

function isCurrencyCashEquivalent(
  currencyId: string,
  currencyMap: Map<string, RewardCurrency>,
): boolean {
  const currency = currencyMap.get(currencyId);
  if (currency?.isCashEquivalent !== undefined) {
    return currency.isCashEquivalent;
  }
  if (currencyId === 'cashback') {
    return true;
  }
  if (currencyId === 'miles') {
    return false;
  }
  return (currency?.defaultTwdValue ?? 1) === 1;
}

function getForeignTransactionFeePercent(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  scenario: SpendingScenario,
): number {
  if (scenario.region !== 'foreign') {
    return 0;
  }
  if (card.foreignFeeWaivedPaymentMethods?.includes(paymentMethod)) {
    return 0;
  }
  return (
    card.foreignTransactionFeePercent ?? DEFAULT_FOREIGN_TRANSACTION_FEE_PERCENT
  );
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

function buildRuleBreakdown(
  rule: RewardRule,
  currencyMap: Map<string, RewardCurrency>,
  valuations?: Record<string, number>,
  spendForRule?: number,
  isOverflowFromReplace?: boolean,
): RuleBreakdown {
  const twdValue = getCurrencyTwdValue(rule.currencyId, currencyMap, valuations);
  const currency = currencyMap.get(rule.currencyId);
  const spendCeilingTwd = getSpendCeilingTwd(rule);
  const effectiveRatePercent = roundRate(rule.ratePercent * twdValue);

  if (spendForRule === undefined) {
    return {
      ruleId: rule.id,
      label: rule.label,
      layer: rule.layer,
      bonusMode: rule.layer === 'bonus' ? (rule.bonusMode ?? 'additive') : undefined,
      exclusiveGroup: rule.exclusiveGroup,
      ratePercent: rule.ratePercent,
      effectiveRatePercent,
      currencyId: rule.currencyId,
      currencyName: currency?.name ?? rule.currencyId,
      currencyUnitLabel: currency?.unitLabel ?? '元',
      rewardCap: rule.rewardCap,
      spendCeilingTwd,
      minSpendTwd: rule.minSpendTwd,
      isCapped: false,
      ...(isOverflowFromReplace ? { isOverflowFromReplace: true } : {}),
    };
  }

  const rawUnits = (spendForRule * rule.ratePercent) / 100;
  const isCapped =
    rule.rewardCap !== undefined && rawUnits > rule.rewardCap.amount + 1e-9;
  const earnedUnits = isCapped ? rule.rewardCap!.amount : rawUnits;
  const appliedSpendTwd =
    isCapped && spendCeilingTwd !== null
      ? Math.min(spendForRule, spendCeilingTwd)
      : roundTwd(spendForRule);
  const estimatedRewardTwd = roundTwd(earnedUnits * twdValue);

  return {
    ruleId: rule.id,
    label: rule.label,
    layer: rule.layer,
    bonusMode: rule.layer === 'bonus' ? (rule.bonusMode ?? 'additive') : undefined,
    exclusiveGroup: rule.exclusiveGroup,
    ratePercent: rule.ratePercent,
    effectiveRatePercent,
    currencyId: rule.currencyId,
    currencyName: currency?.name ?? rule.currencyId,
    currencyUnitLabel: currency?.unitLabel ?? '元',
    rewardCap: rule.rewardCap,
    spendCeilingTwd,
    minSpendTwd: rule.minSpendTwd,
    appliedSpendTwd,
    estimatedRewardUnits: roundUnits(earnedUnits),
    estimatedRewardTwd,
    isCapped,
    ...(isOverflowFromReplace ? { isOverflowFromReplace: true } : {}),
  };
}

function getRuleScore(
  rule: RewardRule,
  currencyMap: Map<string, RewardCurrency>,
  valuations?: Record<string, number>,
  spendAmount?: number,
): number {
  const breakdown = buildRuleBreakdown(rule, currencyMap, valuations, spendAmount);
  return spendAmount !== undefined
    ? (breakdown.estimatedRewardTwd ?? 0)
    : breakdown.effectiveRatePercent;
}

interface CandidatePlan {
  rules: RewardRule[];
  breakdowns: RuleBreakdown[];
  headlineReturnRate: number;
  effectiveReturnRate: number;
  estimatedRewardTwd?: number;
  spendCeilingTwd: number | null;
  requiresSwitchablePlan: boolean;
  switchablePlanId?: string;
  isCashEquivalent: boolean;
}

function isBetterRule(
  candidate: RewardRule,
  best: RewardRule,
  currencyMap: Map<string, RewardCurrency>,
  valuations?: Record<string, number>,
  spendAmount?: number,
): boolean {
  const candScore = getRuleScore(candidate, currencyMap, valuations, spendAmount);
  const bestScore = getRuleScore(best, currencyMap, valuations, spendAmount);
  if (candScore !== bestScore) {
    return candScore > bestScore;
  }
  const candCeiling = ceilingForCompare(getSpendCeilingTwd(candidate));
  const bestCeiling = ceilingForCompare(getSpendCeilingTwd(best));
  if (candCeiling !== bestCeiling) {
    return candCeiling > bestCeiling;
  }
  const candSwitch = Boolean(candidate.switchablePlanId);
  const bestSwitch = Boolean(best.switchablePlanId);
  if (candSwitch !== bestSwitch) {
    return !candSwitch;
  }
  const candCash = isCurrencyCashEquivalent(candidate.currencyId, currencyMap);
  const bestCash = isCurrencyCashEquivalent(best.currencyId, currencyMap);
  if (candCash !== bestCash) {
    return candCash;
  }
  return false;
}

function isBetterCandidate(
  candidate: CandidatePlan,
  best: CandidatePlan | null,
): boolean {
  if (!best) return true;
  const candPrimary = candidate.estimatedRewardTwd ?? candidate.effectiveReturnRate;
  const bestPrimary = best.estimatedRewardTwd ?? best.effectiveReturnRate;
  if (candPrimary !== bestPrimary) {
    return candPrimary > bestPrimary;
  }
  const candCeiling = ceilingForCompare(candidate.spendCeilingTwd);
  const bestCeiling = ceilingForCompare(best.spendCeilingTwd);
  if (candCeiling !== bestCeiling) {
    return candCeiling > bestCeiling;
  }
  if (candidate.requiresSwitchablePlan !== best.requiresSwitchablePlan) {
    return !candidate.requiresSwitchablePlan;
  }
  if (candidate.isCashEquivalent !== best.isCashEquivalent) {
    return candidate.isCashEquivalent;
  }
  return false;
}

function evaluateCardPaymentMethod(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  scenario: SpendingScenario,
  currencyMap: Map<string, RewardCurrency>,
  valuations?: Record<string, number>,
  spendAmount?: number,
): AlternativePaymentCombo | null {
  const rawMatched = card.rules.filter((rule) =>
    matchesRule(rule, scenario, paymentMethod),
  );
  if (rawMatched.length === 0) {
    return null;
  }

  const foreignTransactionFeePercent = getForeignTransactionFeePercent(
    card,
    paymentMethod,
    scenario,
  );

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
      paymentMethod,
      effectiveReturnRate: 0,
      headlineReturnRate: 0,
      ...(spendAmount !== undefined ? { estimatedRewardTwd: 0 } : {}),
      currencyId: fallbackCurrencyId,
      currencyName: fallbackCurrency?.name ?? fallbackCurrencyId,
      spendCeilingTwd: null,
      matchedRuleIds: [],
      ruleBreakdowns: [],
      unmetMinSpendRules: [],
      requiresSwitchablePlan: false,
      foreignTransactionFeePercent,
      generalSpendExcluded: true,
    };
  }

  const eligible: RewardRule[] = [];
  const unmetMinSpendRules: UnmetMinSpendRule[] = [];
  for (const rule of matched) {
    if (
      spendAmount !== undefined &&
      rule.minSpendTwd !== undefined &&
      spendAmount < rule.minSpendTwd
    ) {
      const twdValue = getCurrencyTwdValue(rule.currencyId, currencyMap, valuations);
      unmetMinSpendRules.push({
        ruleId: rule.id,
        label: rule.label,
        ratePercent: rule.ratePercent,
        effectiveRatePercent: roundRate(rule.ratePercent * twdValue),
        minSpendTwd: rule.minSpendTwd,
        shortfallTwd: roundTwd(rule.minSpendTwd - spendAmount),
      });
    } else {
      eligible.push(rule);
    }
  }

  if (eligible.length === 0) {
    const firstMatched = matched[0]!;
    const currency = currencyMap.get(firstMatched.currencyId);
    return {
      paymentMethod,
      effectiveReturnRate: 0,
      headlineReturnRate: 0,
      ...(spendAmount !== undefined ? { estimatedRewardTwd: 0 } : {}),
      currencyId: firstMatched.currencyId,
      currencyName: currency?.name ?? firstMatched.currencyId,
      spendCeilingTwd: null,
      matchedRuleIds: [],
      ruleBreakdowns: [],
      unmetMinSpendRules,
      requiresSwitchablePlan: false,
      foreignTransactionFeePercent,
    };
  }

  const baseRules = eligible.filter((rule) => rule.layer === 'base');
  const bonusRules = eligible.filter((rule) => rule.layer === 'bonus');

  const bestBase = baseRules.reduce<RewardRule | null>((best, candidate) => {
    if (!best) return candidate;
    return isBetterRule(candidate, best, currencyMap, valuations, spendAmount)
      ? candidate
      : best;
  }, null);

  // Pick the highest additive bonus per exclusive group for the active evaluation mode
  const bestAdditiveByGroup = new Map<string, RewardRule>();
  for (const rule of bonusRules) {
    if ((rule.bonusMode ?? 'additive') !== 'additive') {
      continue;
    }
    const groupKey = rule.exclusiveGroup ?? DEFAULT_EXCLUSIVE_GROUP;
    const existing = bestAdditiveByGroup.get(groupKey);
    if (
      !existing ||
      isBetterRule(rule, existing, currencyMap, valuations, spendAmount)
    ) {
      bestAdditiveByGroup.set(groupKey, rule);
    }
  }

  const buildCandidateFromBreakdowns = (
    rules: RewardRule[],
    breakdowns: RuleBreakdown[],
  ): CandidatePlan | null => {
    if (breakdowns.length === 0) return null;
    const headlineReturnRate = roundRate(
      breakdowns
        .filter((b) => !b.isOverflowFromReplace)
        .reduce((sum, b) => sum + b.effectiveRatePercent, 0),
    );
    const spendCeilingTwd = computeComboSpendCeiling(breakdowns);
    const switchablePlanId = rules.find((r) => r.switchablePlanId)?.switchablePlanId;
    const requiresSwitchablePlan = switchablePlanId !== undefined;
    const isCashEquivalent = breakdowns.every((b) =>
      isCurrencyCashEquivalent(b.currencyId, currencyMap),
    );

    if (spendAmount === undefined) {
      return {
        rules,
        breakdowns,
        headlineReturnRate,
        effectiveReturnRate: headlineReturnRate,
        spendCeilingTwd,
        requiresSwitchablePlan,
        ...(switchablePlanId !== undefined ? { switchablePlanId } : {}),
        isCashEquivalent,
      };
    }

    const estimatedRewardTwd = roundTwd(
      breakdowns.reduce((sum, b) => sum + (b.estimatedRewardTwd ?? 0), 0),
    );
    const effectiveReturnRate = roundRate((estimatedRewardTwd / spendAmount) * 100);
    return {
      rules,
      breakdowns,
      headlineReturnRate,
      effectiveReturnRate,
      estimatedRewardTwd,
      spendCeilingTwd,
      requiresSwitchablePlan,
      ...(switchablePlanId !== undefined ? { switchablePlanId } : {}),
      isCashEquivalent,
    };
  };

  let bestCandidate: CandidatePlan | null = null;

  // Candidate 0: base + all exclusive groups' best additive bonuses
  const basePlusAdditives: RewardRule[] = [
    ...(bestBase ? [bestBase] : []),
    ...bestAdditiveByGroup.values(),
  ];
  const additiveBreakdowns = basePlusAdditives.map((rule) =>
    buildRuleBreakdown(rule, currencyMap, valuations, spendAmount),
  );
  const additiveCandidate = buildCandidateFromBreakdowns(
    basePlusAdditives,
    additiveBreakdowns,
  );
  if (additiveCandidate && isBetterCandidate(additiveCandidate, bestCandidate)) {
    bestCandidate = additiveCandidate;
  }

  // Replace candidates: each replace rule replaces base (with overflow to base if capped & spendAmount exceeds ceiling),
  // and stacks with additive bonuses from OTHER exclusive groups.
  const replaceRules = bonusRules.filter((r) => r.bonusMode === 'replace');
  for (const replaceRule of replaceRules) {
    const replaceGroupKey = replaceRule.exclusiveGroup ?? DEFAULT_EXCLUSIVE_GROUP;
    const replaceBreakdown = buildRuleBreakdown(
      replaceRule,
      currencyMap,
      valuations,
      spendAmount,
    );
    const candidateRules: RewardRule[] = [replaceRule];
    const breakdowns: RuleBreakdown[] = [replaceBreakdown];

    if (
      spendAmount !== undefined &&
      bestBase &&
      replaceBreakdown.isCapped &&
      replaceBreakdown.spendCeilingTwd !== null
    ) {
      const overflowSpend = roundTwd(
        spendAmount - replaceBreakdown.spendCeilingTwd,
      );
      if (overflowSpend > 0) {
        candidateRules.push(bestBase);
        breakdowns.push(
          buildRuleBreakdown(
            bestBase,
            currencyMap,
            valuations,
            overflowSpend,
            true,
          ),
        );
      }
    }

    for (const [groupKey, additiveRule] of bestAdditiveByGroup.entries()) {
      if (groupKey !== replaceGroupKey) {
        candidateRules.push(additiveRule);
        breakdowns.push(
          buildRuleBreakdown(additiveRule, currencyMap, valuations, spendAmount),
        );
      }
    }

    const replaceCandidate = buildCandidateFromBreakdowns(
      candidateRules,
      breakdowns,
    );
    if (replaceCandidate && isBetterCandidate(replaceCandidate, bestCandidate)) {
      bestCandidate = replaceCandidate;
    }
  }

  if (!bestCandidate || bestCandidate.breakdowns.length === 0) {
    return null;
  }

  const primaryBreakdown = bestCandidate.breakdowns.reduce((best, curr) => {
    const currScore =
      spendAmount !== undefined
        ? (curr.estimatedRewardTwd ?? 0)
        : curr.effectiveRatePercent;
    const bestScore =
      spendAmount !== undefined
        ? (best.estimatedRewardTwd ?? 0)
        : best.effectiveRatePercent;
    if (currScore !== bestScore) {
      return currScore > bestScore ? curr : best;
    }
    if (curr.layer === 'bonus' && best.layer === 'base') {
      return curr;
    }
    return best;
  });

  return {
    paymentMethod,
    effectiveReturnRate: bestCandidate.effectiveReturnRate,
    headlineReturnRate: bestCandidate.headlineReturnRate,
    ...(bestCandidate.estimatedRewardTwd !== undefined
      ? { estimatedRewardTwd: bestCandidate.estimatedRewardTwd }
      : {}),
    currencyId: primaryBreakdown.currencyId,
    currencyName: primaryBreakdown.currencyName,
    spendCeilingTwd: bestCandidate.spendCeilingTwd,
    matchedRuleIds: bestCandidate.breakdowns.map((b) => b.ruleId),
    ruleBreakdowns: bestCandidate.breakdowns,
    unmetMinSpendRules,
    requiresSwitchablePlan: bestCandidate.requiresSwitchablePlan,
    ...(bestCandidate.switchablePlanId !== undefined
      ? { switchablePlanId: bestCandidate.switchablePlanId }
      : {}),
    foreignTransactionFeePercent,
  };
}

function isComboCashEquivalent(
  combo: AlternativePaymentCombo,
  currencyMap: Map<string, RewardCurrency>,
): boolean {
  if (combo.ruleBreakdowns.length > 0) {
    return combo.ruleBreakdowns.every((b) =>
      isCurrencyCashEquivalent(b.currencyId, currencyMap),
    );
  }
  return isCurrencyCashEquivalent(combo.currencyId, currencyMap);
}

function compareCombos(
  a: AlternativePaymentCombo,
  b: AlternativePaymentCombo,
  currencyMap: Map<string, RewardCurrency>,
): number {
  const aPrimary = a.estimatedRewardTwd ?? a.effectiveReturnRate;
  const bPrimary = b.estimatedRewardTwd ?? b.effectiveReturnRate;
  if (bPrimary !== aPrimary) {
    return bPrimary - aPrimary;
  }

  // 1. 無上限／封頂金額較高
  const aCeiling = ceilingForCompare(a.spendCeilingTwd);
  const bCeiling = ceilingForCompare(b.spendCeilingTwd);
  if (bCeiling !== aCeiling) {
    return bCeiling - aCeiling;
  }

  // 2. 免切換方案
  if (a.requiresSwitchablePlan !== b.requiresSwitchablePlan) {
    return a.requiresSwitchablePlan ? 1 : -1;
  }

  // 3. 現金／等值點數優先
  const aCash = isComboCashEquivalent(a, currencyMap);
  const bCash = isComboCashEquivalent(b, currencyMap);
  if (aCash !== bCash) {
    return aCash ? -1 : 1;
  }

  // 4. 免國外交易手續費
  if (a.foreignTransactionFeePercent !== b.foreignTransactionFeePercent) {
    return a.foreignTransactionFeePercent - b.foreignTransactionFeePercent;
  }

  return 0;
}

function comparePaymentCombos(
  a: PaymentCombo,
  b: PaymentCombo,
  currencyMap: Map<string, RewardCurrency>,
): number {
  const cmp = compareCombos(a, b, currencyMap);
  if (cmp !== 0) return cmp;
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
    spendAmount,
    paymentMethodFilter,
  } = input;
  const validSpendAmount =
    spendAmount !== undefined &&
    Number.isFinite(spendAmount) &&
    spendAmount > 0
      ? spendAmount
      : undefined;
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
    const methodCombos: AlternativePaymentCombo[] = [];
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
        validSpendAmount,
      );
      if (candidate) {
        methodCombos.push(candidate);
      }
    }

    if (methodCombos.length === 0) {
      continue;
    }

    methodCombos.sort((a, b) => compareCombos(a, b, currencyMap));
    const [bestMethod, ...otherPaymentMethods] = methodCombos;
    if (bestMethod) {
      const cardCombo: PaymentCombo = {
        cardId: card.id,
        cardName: card.name,
        issuer: card.issuer,
        ...bestMethod,
        otherPaymentMethods,
      };
      if (walletIdSet.has(card.id)) {
        ownedBestPerCard.push(cardCombo);
      } else {
        unownedBestPerCard.push(cardCombo);
      }
    }
  }

  const sortedOwned = ownedBestPerCard.sort((a, b) =>
    comparePaymentCombos(a, b, currencyMap),
  );
  const sortedUnowned = unownedBestPerCard.sort((a, b) =>
    comparePaymentCombos(a, b, currencyMap),
  );

  return {
    scenario: effectiveScenario,
    ...(validSpendAmount !== undefined ? { spendAmount: validSpendAmount } : {}),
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
