import type {
  CardDefinition,
  EvaluateRewardsInput,
  EvaluateRewardsResult,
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

function roundRate(rate: number): number {
  return Math.round(rate * 10000) / 10000;
}

function isPaymentMethodCompatible(
  paymentMethod: PaymentMethod,
  channel: SpendChannel,
): boolean {
  return PAYMENT_METHOD_CHANNELS[paymentMethod].includes(channel);
}

function matchesRule(
  rule: RewardRule,
  scenario: SpendingScenario,
  paymentMethod: PaymentMethod,
): boolean {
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

function evaluateCardPaymentMethod(
  card: CardDefinition,
  paymentMethod: PaymentMethod,
  scenario: SpendingScenario,
  currencyMap: Map<string, RewardCurrency>,
  valuations?: Record<string, number>,
): PaymentCombo | null {
  const matched = card.rules.filter((rule) =>
    matchesRule(rule, scenario, paymentMethod),
  );
  if (matched.length === 0) {
    return null;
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
  const { scenario, catalog, wallet, valuations, topN = 3 } = input;
  const walletIdSet = new Set(wallet.cardIds);
  const currencyMap = new Map<string, RewardCurrency>(
    catalog.currencies.map((currency) => [currency.id, currency]),
  );

  const ownedBestPerCard: PaymentCombo[] = [];
  const unownedBestPerCard: PaymentCombo[] = [];

  for (const card of catalog.cards) {
    let bestForCard: PaymentCombo | null = null;
    for (const paymentMethod of card.supportedPaymentMethods) {
      if (!isPaymentMethodCompatible(paymentMethod, scenario.channel)) {
        continue;
      }
      const candidate = evaluateCardPaymentMethod(
        card,
        paymentMethod,
        scenario,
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
    scenario,
    topCombos: sortedOwned.slice(0, topN),
    unownedBestCombo: sortedUnowned[0] ?? null,
  };
}
