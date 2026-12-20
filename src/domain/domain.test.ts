import { describe, expect, it } from 'vitest';
import { SAMPLE_WALLET, SEED_CARD_CATALOG } from '../data';
import {
  evaluateRewards,
  type CardCatalog,
  type SpendingScenario,
  type Wallet,
} from './index';

const domesticDiningScenario: SpendingScenario = {
  id: 'domestic_dining',
  label: '國內餐飲',
  category: 'dining',
  region: 'domestic',
  channel: 'in_person',
};

const sampleCatalog: CardCatalog = {
  version: 1,
  updatedAt: '2026-01-01',
  currencies: [
    { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
    { id: 'line_points', name: 'LINE POINTS', defaultTwdValue: 1, unitLabel: '點' },
    { id: 'tree_points', name: '小樹點', defaultTwdValue: 1, unitLabel: '點' },
    { id: 'taishin_points', name: '台新 Point', defaultTwdValue: 1, unitLabel: '點' },
  ],
  scenarios: [domesticDiningScenario],
  cards: [
    {
      id: 'card-a',
      name: '卡片 A',
      issuer: '銀行 A',
      version: 1,
      verifiedAt: '2026-01-01',
      supportedPaymentMethods: ['physical_card', 'line_pay'],
      rules: [
        {
          id: 'a-base',
          label: '國內基本回饋',
          layer: 'base',
          ratePercent: 1,
          currencyId: 'cashback',
          regions: ['domestic'],
        },
        {
          id: 'a-dining-linepay',
          label: '餐飲 LINE Pay 加碼',
          layer: 'bonus',
          bonusMode: 'additive',
          ratePercent: 2.5,
          currencyId: 'cashback',
          categories: ['dining'],
          paymentMethods: ['line_pay'],
        },
      ],
    },
    {
      id: 'card-b',
      name: '卡片 B',
      issuer: '銀行 B',
      version: 1,
      verifiedAt: '2026-01-01',
      supportedPaymentMethods: ['physical_card', 'apple_pay'],
      rules: [
        {
          id: 'b-base',
          label: '一般回饋',
          layer: 'base',
          ratePercent: 0.3,
          currencyId: 'tree_points',
        },
        {
          id: 'b-dining-replace',
          label: '指定餐飲 3%',
          layer: 'bonus',
          bonusMode: 'replace',
          ratePercent: 3,
          currencyId: 'tree_points',
          categories: ['dining'],
        },
      ],
    },
    {
      id: 'card-c',
      name: '卡片 C',
      issuer: '銀行 C',
      version: 1,
      verifiedAt: '2026-01-01',
      supportedPaymentMethods: ['physical_card'],
      rules: [
        {
          id: 'c-base',
          label: '一般回饋',
          layer: 'base',
          ratePercent: 2,
          currencyId: 'line_points',
        },
      ],
    },
    {
      id: 'card-d',
      name: '卡片 D',
      issuer: '銀行 D',
      version: 1,
      verifiedAt: '2026-01-01',
      supportedPaymentMethods: ['physical_card'],
      rules: [
        {
          id: 'd-base',
          label: '一般回饋',
          layer: 'base',
          ratePercent: 0.5,
          currencyId: 'taishin_points',
        },
      ],
    },
    {
      id: 'card-unowned',
      name: '未持有神卡',
      issuer: '銀行 E',
      version: 1,
      verifiedAt: '2026-01-01',
      supportedPaymentMethods: ['physical_card'],
      rules: [
        {
          id: 'e-base',
          label: '神卡回饋',
          layer: 'base',
          ratePercent: 10,
          currencyId: 'cashback',
        },
      ],
    },
  ],
};

describe('Core Domain Seam: evaluateRewards', () => {
  it('ranks Top 3 payment combos descending by effective return rate for wallet cards only (one slot per card)', () => {
    const wallet: Wallet = {
      cardIds: ['card-a', 'card-b', 'card-c', 'card-d'],
    };

    const result = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: sampleCatalog,
      wallet,
    });

    expect(result.topCombos).toHaveLength(3);
    expect(result.topCombos.map((combo) => combo.cardId)).toEqual([
      'card-a',
      'card-b',
      'card-c',
    ]);
    expect(result.topCombos[0]).toMatchObject({
      cardId: 'card-a',
      cardName: '卡片 A',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 3.5,
      currencyId: 'cashback',
      currencyName: '刷卡金',
    });
    expect(result.topCombos[1]).toMatchObject({
      cardId: 'card-b',
      cardName: '卡片 B',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 3,
      currencyId: 'tree_points',
      currencyName: '小樹點',
    });
    expect(result.topCombos[2]).toMatchObject({
      cardId: 'card-c',
      cardName: '卡片 C',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
      currencyId: 'line_points',
      currencyName: 'LINE POINTS',
    });
  });

  it('converts raw rate into effective return rate using currency valuations', () => {
    const milesCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'miles', name: '航空哩程', defaultTwdValue: 0.4, unitLabel: '哩' },
      ],
      scenarios: [domesticDiningScenario],
      cards: [
        {
          id: 'miles-card',
          name: '哩程卡',
          issuer: '銀行 M',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'm-base',
              label: '哩程回饋',
              layer: 'base',
              ratePercent: 5,
              currencyId: 'miles',
            },
          ],
        },
        {
          id: 'cash-card',
          name: '現金回饋卡',
          issuer: '銀行 C',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'c-base',
              label: '刷卡金回饋',
              layer: 'base',
              ratePercent: 2.5,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const wallet: Wallet = { cardIds: ['miles-card', 'cash-card'] };

    // Default valuation: miles = 0.4 -> 5% * 0.4 = 2.0% < cashback 2.5%
    const defaultResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet,
    });
    expect(defaultResult.topCombos[0]).toMatchObject({
      cardId: 'cash-card',
      effectiveReturnRate: 2.5,
    });
    expect(defaultResult.topCombos[1]).toMatchObject({
      cardId: 'miles-card',
      effectiveReturnRate: 2,
      currencyName: '航空哩程',
    });

    // Custom valuation: miles = 0.6 -> 5% * 0.6 = 3.0% > cashback 2.5%
    const highMilesResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet,
      valuations: { miles: 0.6 },
    });
    expect(highMilesResult.topCombos[0]).toMatchObject({
      cardId: 'miles-card',
      effectiveReturnRate: 3,
    });
  });

  it('excludes incompatible channel payment methods and handles empty wallet gracefully', () => {
    const onlineScenario: SpendingScenario = {
      id: 'online_shopping',
      label: '網購消費',
      category: 'online_shopping',
      region: 'domestic',
      channel: 'online',
    };

    const onlineCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [onlineScenario],
      cards: [
        {
          id: 'physical-only',
          name: '純實體卡',
          issuer: '銀行 P',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'p-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 5,
              currencyId: 'cashback',
            },
          ],
        },
        {
          id: 'online-ready',
          name: '網購卡',
          issuer: '銀行 O',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card', 'online_card'],
          rules: [
            {
              id: 'o-base',
              label: '網購回饋',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const result = evaluateRewards({
      scenario: onlineScenario,
      catalog: onlineCatalog,
      wallet: { cardIds: ['physical-only', 'online-ready'] },
    });

    expect(result.topCombos).toHaveLength(1);
    expect(result.topCombos[0]).toMatchObject({
      cardId: 'online-ready',
      paymentMethod: 'online_card',
      effectiveReturnRate: 3,
    });

    const emptyResult = evaluateRewards({
      scenario: onlineScenario,
      catalog: onlineCatalog,
      wallet: { cardIds: [] },
    });
    expect(emptyResult.topCombos).toEqual([]);
  });

  it('produces ranked Top 3 combos for each basic scenario in the seed catalog and sample wallet', () => {
    const scenarioById = new Map(
      SEED_CARD_CATALOG.scenarios.map((s) => [s.id, s]),
    );

    const dining = scenarioById.get('domestic_dining');
    const online = scenarioById.get('online_shopping');
    const cvs = scenarioById.get('convenience_store');
    const foreign = scenarioById.get('foreign_in_person');

    expect(dining).toBeDefined();
    expect(online).toBeDefined();
    expect(cvs).toBeDefined();
    expect(foreign).toBeDefined();

    const diningResult = evaluateRewards({
      scenario: dining!,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(diningResult.topCombos).toHaveLength(3);
    expect(diningResult.topCombos[0]).toMatchObject({
      cardName: '國泰世華 CUBE 卡',
      effectiveReturnRate: 3.3,
      currencyName: '小樹點',
    });

    const onlineResult = evaluateRewards({
      scenario: online!,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(onlineResult.topCombos[0]).toMatchObject({
      cardName: '台新 @GoGo 卡',
      effectiveReturnRate: 3.8,
      currencyName: '台新 Point',
    });

    const cvsResult = evaluateRewards({
      scenario: cvs!,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(cvsResult.topCombos[0]).toMatchObject({
      cardName: '玉山 Unicard',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 3.5,
      currencyName: '刷卡金',
    });

    const foreignResult = evaluateRewards({
      scenario: foreign!,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(foreignResult.topCombos[0]).toMatchObject({
      cardName: '台北富邦 J 卡',
      effectiveReturnRate: 3.5,
      currencyName: 'LINE POINTS',
    });
  });
});
