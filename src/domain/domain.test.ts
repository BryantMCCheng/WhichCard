import { describe, expect, it } from 'vitest';
import { SAMPLE_WALLET, SEED_CARD_CATALOG } from '../data';
import {
  createFixedClock,
  createMemoryStorage,
  evaluateRewards,
  loadWalletState,
  resolveSampleWallet,
  saveWalletState,
  searchCardCatalog,
  summarizeCardRuleValidity,
  toggleCardInWallet,
  WALLET_STORAGE_KEY,
  type CardCatalog,
  type CardDefinition,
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

  it('distinguishes additive vs replace bonus modes, picks highest within exclusive groups, stacks distinct groups, and computes independent spend ceilings', () => {
    const layeredCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'tree_points', name: '小樹點', defaultTwdValue: 1, unitLabel: '點' },
      ],
      scenarios: [domesticDiningScenario],
      cards: [
        {
          id: 'stacked-additive-card',
          name: '多層疊加卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['line_pay'],
          rules: [
            {
              id: 'sa-base',
              label: '一般基本回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'sa-group1-low',
              label: '餐飲小額加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 2,
              currencyId: 'cashback',
              rewardCap: { amount: 200, period: 'monthly' },
            },
            {
              id: 'sa-group1-high',
              label: 'LINE Pay 餐飲加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 3,
              currencyId: 'cashback',
              rewardCap: { amount: 300, period: 'monthly' },
            },
            {
              id: 'sa-group2-promo',
              label: '限時活動加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              exclusiveGroup: 'campaign',
              ratePercent: 1.5,
              currencyId: 'cashback',
              rewardCap: { amount: 150, period: 'campaign' },
            },
          ],
        },
        {
          id: 'replace-and-stack-card',
          name: '取代再疊加卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'rs-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 0.3,
              currencyId: 'tree_points',
            },
            {
              id: 'rs-replace-low',
              label: '基本指定方案',
              layer: 'bonus',
              bonusMode: 'replace',
              exclusiveGroup: 'plan',
              ratePercent: 2.5,
              currencyId: 'tree_points',
            },
            {
              id: 'rs-replace-high',
              label: '高階餐飲方案',
              layer: 'bonus',
              bonusMode: 'replace',
              exclusiveGroup: 'plan',
              ratePercent: 3,
              currencyId: 'tree_points',
              rewardCap: { amount: 600, period: 'monthly' },
            },
            {
              id: 'rs-extra-promo',
              label: '銀行加碼活動',
              layer: 'bonus',
              bonusMode: 'additive',
              exclusiveGroup: 'promo',
              ratePercent: 2,
              currencyId: 'tree_points',
              rewardCap: { amount: 200, period: 'monthly' },
            },
          ],
        },
        {
          id: 'same-group-compete-card',
          name: '同組互斥卡',
          issuer: '銀行 C',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'sg-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'sg-replace',
              label: '取代基礎 3%',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 3,
              currencyId: 'cashback',
              rewardCap: { amount: 300, period: 'monthly' },
            },
            {
              id: 'sg-additive',
              label: '疊加加碼 +2.5%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 2.5,
              currencyId: 'cashback',
              rewardCap: { amount: 250, period: 'monthly' },
            },
          ],
        },
      ],
    };

    const result = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: layeredCatalog,
      wallet: {
        cardIds: [
          'stacked-additive-card',
          'replace-and-stack-card',
          'same-group-compete-card',
        ],
      },
    });

    // 1) stacked-additive-card: base 1% + max(2%, 3%) + distinct group 1.5% = 5.5%
    expect(result.topCombos[0]).toMatchObject({
      cardId: 'stacked-additive-card',
      effectiveReturnRate: 5.5,
      spendCeilingTwd: 10000,
      matchedRuleIds: ['sa-base', 'sa-group1-high', 'sa-group2-promo'],
    });
    expect(result.topCombos[0]!.ruleBreakdowns).toEqual([
      expect.objectContaining({
        ruleId: 'sa-base',
        layer: 'base',
        ratePercent: 1,
        effectiveRatePercent: 1,
        spendCeilingTwd: null,
      }),
      expect.objectContaining({
        ruleId: 'sa-group1-high',
        layer: 'bonus',
        bonusMode: 'additive',
        ratePercent: 3,
        effectiveRatePercent: 3,
        rewardCap: { amount: 300, period: 'monthly' },
        spendCeilingTwd: 10000,
      }),
      expect.objectContaining({
        ruleId: 'sa-group2-promo',
        layer: 'bonus',
        bonusMode: 'additive',
        exclusiveGroup: 'campaign',
        ratePercent: 1.5,
        effectiveRatePercent: 1.5,
        rewardCap: { amount: 150, period: 'campaign' },
        spendCeilingTwd: 10000,
      }),
    ]);

    // 2) replace-and-stack-card: replace 3% (not 3.3%!) + distinct promo +2% = 5.0%
    // independent ceilings: replace 600/3% = 20,000; promo 200/2% = 10,000 -> combo ceiling = 10,000
    expect(result.topCombos[1]).toMatchObject({
      cardId: 'replace-and-stack-card',
      effectiveReturnRate: 5,
      spendCeilingTwd: 10000,
      matchedRuleIds: ['rs-replace-high', 'rs-extra-promo'],
    });
    expect(result.topCombos[1]!.ruleBreakdowns).toEqual([
      expect.objectContaining({
        ruleId: 'rs-replace-high',
        layer: 'bonus',
        bonusMode: 'replace',
        ratePercent: 3,
        spendCeilingTwd: 20000,
      }),
      expect.objectContaining({
        ruleId: 'rs-extra-promo',
        layer: 'bonus',
        bonusMode: 'additive',
        ratePercent: 2,
        spendCeilingTwd: 10000,
      }),
    ]);

    // 3) same-group-compete-card: default group mutually exclusive -> base 1% + additive 2.5% = 3.5% beats replace 3%
    expect(result.topCombos[2]).toMatchObject({
      cardId: 'same-group-compete-card',
      effectiveReturnRate: 3.5,
      spendCeilingTwd: 10000,
      matchedRuleIds: ['sg-base', 'sg-additive'],
    });
  });

  it('truncates independent reward caps, overflows excess spend to base layer, and re-ranks Top 3 when spendAmount is given', () => {
    const capCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [domesticDiningScenario],
      cards: [
        {
          id: 'additive-capped',
          name: '高趴低封頂疊加卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'ac-base',
              label: '一般基本 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'ac-bonus',
              label: '餐飲加碼 +4%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 4,
              currencyId: 'cashback',
              rewardCap: { amount: 200, period: 'monthly' },
            },
          ],
        },
        {
          id: 'replace-capped',
          name: '高趴低封頂取代卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'rc-base',
              label: '一般基本 0.5%',
              layer: 'base',
              ratePercent: 0.5,
              currencyId: 'cashback',
            },
            {
              id: 'rc-bonus',
              label: '餐飲取代 5%',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 5,
              currencyId: 'cashback',
              rewardCap: { amount: 300, period: 'monthly' },
            },
          ],
        },
        {
          id: 'unlimited-mid',
          name: '無上限 2% 卡',
          issuer: '銀行 C',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'um-base',
              label: '一般消費無上限 2%',
              layer: 'base',
              ratePercent: 2,
              currencyId: 'cashback',
            },
          ],
        },
        {
          id: 'multi-cap-stack',
          name: '雙重獨立上限卡',
          issuer: '銀行 D',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'mc-base',
              label: '一般 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'mc-b1',
              label: '第一組加碼 +3%',
              layer: 'bonus',
              bonusMode: 'additive',
              exclusiveGroup: 'g1',
              ratePercent: 3,
              currencyId: 'cashback',
              rewardCap: { amount: 300, period: 'monthly' },
            },
            {
              id: 'mc-b2',
              label: '第二組加碼 +2%',
              layer: 'bonus',
              bonusMode: 'additive',
              exclusiveGroup: 'g2',
              ratePercent: 2,
              currencyId: 'cashback',
              rewardCap: { amount: 600, period: 'monthly' },
            },
          ],
        },
        {
          id: 'exclusive-switch-on-amount',
          name: '大額改走高封頂互斥卡',
          issuer: '銀行 E',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'es-base',
              label: '一般 0.5%',
              layer: 'base',
              ratePercent: 0.5,
              currencyId: 'cashback',
            },
            {
              id: 'es-tiny-cap',
              label: '小額高趴 +5%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 5,
              currencyId: 'cashback',
              rewardCap: { amount: 100, period: 'monthly' },
            },
            {
              id: 'es-big-cap',
              label: '大額穩健 +2%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 2,
              currencyId: 'cashback',
              rewardCap: { amount: 1000, period: 'monthly' },
            },
          ],
        },
      ],
    };

    // Without spendAmount: 5% cards lead unlimited 2% card
    const noAmount = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: capCatalog,
      wallet: { cardIds: ['additive-capped', 'replace-capped', 'unlimited-mid'] },
    });
    expect(noAmount.spendAmount).toBeUndefined();
    expect(noAmount.topCombos.map((c) => c.cardId)).toEqual([
      'replace-capped', // 5%, ceiling 6000 > additive-capped ceiling 5000
      'additive-capped',
      'unlimited-mid',
    ]);
    expect(noAmount.topCombos[0]!.estimatedRewardTwd).toBeUndefined();

    // With spendAmount = 50,000: unlimited 2% (NT$1,000) overtakes additive-capped (NT$700) and replace-capped (NT$520)
    const bigSpend = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: capCatalog,
      wallet: { cardIds: ['additive-capped', 'replace-capped', 'unlimited-mid'] },
      spendAmount: 50000,
    });
    expect(bigSpend.spendAmount).toBe(50000);
    expect(bigSpend.topCombos.map((c) => c.cardId)).toEqual([
      'unlimited-mid',
      'additive-capped',
      'replace-capped',
    ]);

    expect(bigSpend.topCombos[0]).toMatchObject({
      cardId: 'unlimited-mid',
      estimatedRewardTwd: 1000,
      effectiveReturnRate: 2,
      headlineReturnRate: 2,
    });

    // additive-capped: 50,000 * 1% = 500 + min(50,000 * 4%, 200) = 200 -> NT$700 (1.4%)
    expect(bigSpend.topCombos[1]).toMatchObject({
      cardId: 'additive-capped',
      estimatedRewardTwd: 700,
      effectiveReturnRate: 1.4,
      headlineReturnRate: 5,
    });
    expect(bigSpend.topCombos[1]!.ruleBreakdowns).toEqual([
      expect.objectContaining({
        ruleId: 'ac-base',
        appliedSpendTwd: 50000,
        estimatedRewardTwd: 500,
        isCapped: false,
      }),
      expect.objectContaining({
        ruleId: 'ac-bonus',
        appliedSpendTwd: 5000,
        estimatedRewardTwd: 200,
        isCapped: true,
      }),
    ]);

    // replace-capped: first 6,000 at 5% = 300 (capped) + overflow 44,000 at 0.5% base = 220 -> NT$520 (1.04%)
    expect(bigSpend.topCombos[2]).toMatchObject({
      cardId: 'replace-capped',
      estimatedRewardTwd: 520,
      effectiveReturnRate: 1.04,
      headlineReturnRate: 5,
    });
    expect(bigSpend.topCombos[2]!.ruleBreakdowns).toEqual([
      expect.objectContaining({
        ruleId: 'rc-bonus',
        appliedSpendTwd: 6000,
        estimatedRewardTwd: 300,
        isCapped: true,
      }),
      expect.objectContaining({
        ruleId: 'rc-base',
        appliedSpendTwd: 44000,
        estimatedRewardTwd: 220,
        isCapped: false,
        isOverflowFromReplace: true,
      }),
    ]);

    // When spendAmount <= replace rule's ceiling (4,000 <= 6,000), NO overflow to base occurs
    const smallReplaceSpend = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: capCatalog,
      wallet: { cardIds: ['replace-capped'] },
      spendAmount: 4000,
    });
    expect(smallReplaceSpend.topCombos[0]).toMatchObject({
      estimatedRewardTwd: 200,
      effectiveReturnRate: 5,
      matchedRuleIds: ['rc-bonus'],
    });
    expect(smallReplaceSpend.topCombos[0]!.ruleBreakdowns).toHaveLength(1);
    expect(smallReplaceSpend.topCombos[0]!.ruleBreakdowns[0]).toMatchObject({
      ruleId: 'rc-bonus',
      appliedSpendTwd: 4000,
      estimatedRewardTwd: 200,
      isCapped: false,
    });

    // Two distinct additive groups truncate independently at 20,000:
    // base 1% = 200, g1 +3% cap 300 (capped at 10k) = 300, g2 +2% cap 600 (not capped at 20k) = 400 -> 900 (4.5%)
    const multiCap = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: capCatalog,
      wallet: { cardIds: ['multi-cap-stack'] },
      spendAmount: 20000,
    });
    expect(multiCap.topCombos[0]).toMatchObject({
      estimatedRewardTwd: 900,
      effectiveReturnRate: 4.5,
      headlineReturnRate: 6,
    });
    expect(multiCap.topCombos[0]!.ruleBreakdowns).toEqual([
      expect.objectContaining({ ruleId: 'mc-base', estimatedRewardTwd: 200, isCapped: false }),
      expect.objectContaining({ ruleId: 'mc-b1', estimatedRewardTwd: 300, isCapped: true }),
      expect.objectContaining({ ruleId: 'mc-b2', estimatedRewardTwd: 400, isCapped: false }),
    ]);

    // Mutually exclusive group picks best for actual spendAmount: at 20,000, +2% (400) beats +5% cap 100 (100)
    const exclusiveAt20k = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: capCatalog,
      wallet: { cardIds: ['exclusive-switch-on-amount'] },
      spendAmount: 20000,
    });
    expect(exclusiveAt20k.topCombos[0]).toMatchObject({
      estimatedRewardTwd: 500, // 20000 * 0.5% (100) + 20000 * 2% (400)
      effectiveReturnRate: 2.5,
      matchedRuleIds: ['es-base', 'es-big-cap'],
    });
  });

  it('surfaces minSpendTwd reminder when spendAmount is omitted, excludes bonus below threshold, and applies at/above threshold', () => {
    const minSpendCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [domesticDiningScenario],
      cards: [
        {
          id: 'min-spend-card',
          name: '滿額加碼卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'ms-base',
              label: '一般基本 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'ms-bonus-high',
              label: '單筆滿千餐飲加碼 +4%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 4,
              currencyId: 'cashback',
              minSpendTwd: 1000,
            },
            {
              id: 'ms-bonus-fallback',
              label: '餐飲無低消加碼 +1%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 1,
              currencyId: 'cashback',
            },
          ],
        },
        {
          id: 'steady-card',
          name: '無門檻 3% 卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'st-base',
              label: '一般 3%',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const wallet: Wallet = { cardIds: ['min-spend-card', 'steady-card'] };

    // 1) No spendAmount: 5% wins (1% + 4%) and carries minSpendTwd: 1000 reminder
    const noAmount = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: minSpendCatalog,
      wallet,
    });
    expect(noAmount.topCombos[0]).toMatchObject({
      cardId: 'min-spend-card',
      effectiveReturnRate: 5,
      unmetMinSpendRules: [],
    });
    expect(noAmount.topCombos[0]!.ruleBreakdowns).toEqual([
      expect.objectContaining({ ruleId: 'ms-base', minSpendTwd: undefined }),
      expect.objectContaining({ ruleId: 'ms-bonus-high', minSpendTwd: 1000 }),
    ]);

    // 2) spendAmount = 500 (< 1000): ms-bonus-high excluded, falls back to ms-bonus-fallback (1% + 1% = 2% -> NT$10)
    // steady-card (3% -> NT$15) overtakes min-spend-card!
    const belowMin = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: minSpendCatalog,
      wallet,
      spendAmount: 500,
    });
    expect(belowMin.topCombos.map((c) => c.cardId)).toEqual([
      'steady-card',
      'min-spend-card',
    ]);
    expect(belowMin.topCombos[1]).toMatchObject({
      cardId: 'min-spend-card',
      estimatedRewardTwd: 10,
      effectiveReturnRate: 2,
      matchedRuleIds: ['ms-base', 'ms-bonus-fallback'],
      unmetMinSpendRules: [
        {
          ruleId: 'ms-bonus-high',
          label: '單筆滿千餐飲加碼 +4%',
          ratePercent: 4,
          effectiveRatePercent: 4,
          minSpendTwd: 1000,
          shortfallTwd: 500,
        },
      ],
    });

    // 3) spendAmount = 1000 (exact threshold): ms-bonus-high applies -> 5% (NT$50) beats steady-card (NT$30)
    const atMin = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: minSpendCatalog,
      wallet,
      spendAmount: 1000,
    });
    expect(atMin.topCombos.map((c) => c.cardId)).toEqual([
      'min-spend-card',
      'steady-card',
    ]);
    expect(atMin.topCombos[0]).toMatchObject({
      cardId: 'min-spend-card',
      estimatedRewardTwd: 50,
      effectiveReturnRate: 5,
      matchedRuleIds: ['ms-base', 'ms-bonus-high'],
      unmetMinSpendRules: [],
    });
  });

  it('deduplicates Top 3 to one slot per card and attaches ranked otherPaymentMethods that adapt when spendAmount is given', () => {
    const multiMethodCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [domesticDiningScenario],
      cards: [
        {
          id: 'super-card',
          name: '多支付神卡',
          issuer: '銀行 S',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: [
            'physical_card',
            'apple_pay',
            'line_pay',
            'jkopay',
          ],
          rules: [
            {
              id: 'sc-base',
              label: '一般 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'sc-linepay',
              label: 'LINE Pay 加碼 +3%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 3,
              currencyId: 'cashback',
              paymentMethods: ['line_pay'],
              rewardCap: { amount: 300, period: 'monthly' },
            },
            {
              id: 'sc-jkopay',
              label: '街口無上限加碼 +1.5%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 1.5,
              currencyId: 'cashback',
              paymentMethods: ['jkopay'],
            },
            {
              id: 'sc-applepay',
              label: 'Apple Pay 加碼 +1%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 1,
              currencyId: 'cashback',
              paymentMethods: ['apple_pay'],
            },
          ],
        },
        {
          id: 'second-card',
          name: '第二張卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 's2-base',
              label: '一般 1.2%',
              layer: 'base',
              ratePercent: 1.2,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const wallet: Wallet = { cardIds: ['super-card', 'second-card'] };

    // Without spendAmount: super-card takes ONE slot with line_pay (4%), leaving slot #2 for second-card (1.2%)
    const noAmount = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: multiMethodCatalog,
      wallet,
    });
    expect(noAmount.topCombos.map((c) => c.cardId)).toEqual([
      'super-card',
      'second-card',
    ]);
    expect(noAmount.topCombos[0]).toMatchObject({
      cardId: 'super-card',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 4,
    });
    expect(
      noAmount.topCombos[0]!.otherPaymentMethods.map((m) => ({
        paymentMethod: m.paymentMethod,
        effectiveReturnRate: m.effectiveReturnRate,
      })),
    ).toEqual([
      { paymentMethod: 'jkopay', effectiveReturnRate: 2.5 },
      { paymentMethod: 'apple_pay', effectiveReturnRate: 2 },
      { paymentMethod: 'physical_card', effectiveReturnRate: 1 },
    ]);

    // With spendAmount = 50,000:
    // jkopay = 50,000 * 2.5% = 1,250; apple_pay = 50,000 * 2% = 1,000;
    // line_pay = 50,000 * 1% (500) + 300 cap = 800; physical_card = 500
    // Primary flips from line_pay -> jkopay, and otherPaymentMethods re-ranks too!
    const at50k = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: multiMethodCatalog,
      wallet,
      spendAmount: 50000,
    });
    expect(at50k.topCombos[0]).toMatchObject({
      cardId: 'super-card',
      paymentMethod: 'jkopay',
      estimatedRewardTwd: 1250,
      effectiveReturnRate: 2.5,
    });
    expect(
      at50k.topCombos[0]!.otherPaymentMethods.map((m) => ({
        paymentMethod: m.paymentMethod,
        estimatedRewardTwd: m.estimatedRewardTwd,
      })),
    ).toEqual([
      { paymentMethod: 'apple_pay', estimatedRewardTwd: 1000 },
      { paymentMethod: 'line_pay', estimatedRewardTwd: 800 },
      { paymentMethod: 'physical_card', estimatedRewardTwd: 500 },
    ]);
  });

  it('breaks ties strictly by unlimited/higher ceiling > no switchable plan > cash/par-value points > no foreign transaction fee', () => {
    const foreignScenario: SpendingScenario = {
      id: 'foreign_in_person',
      label: '海外實體消費',
      category: 'general',
      region: 'foreign',
      channel: 'in_person',
    };

    const tieCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'line_points', name: 'LINE POINTS', defaultTwdValue: 1, unitLabel: '點' },
        { id: 'miles', name: '航空哩程', defaultTwdValue: 0.4, unitLabel: '哩' },
      ],
      scenarios: [foreignScenario],
      cards: [
        // Intentionally shuffled order + cardIds so alphabetical cardId CANNOT accidentally pass!
        {
          id: 'z-rank1-unlimited',
          name: '無上限但需切換哩程含手續費卡',
          issuer: '銀行 1',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 1.5,
          rules: [
            {
              id: 'r1',
              label: '海外哩程 7.5% (3%等值) 無上限',
              layer: 'base',
              ratePercent: 7.5,
              currencyId: 'miles',
              switchablePlanId: 'travel-plan',
            },
          ],
        },
        {
          id: 'y-rank2-ceiling-20k',
          name: '封頂2萬但需切換哩程含手續費卡',
          issuer: '銀行 2',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 1.5,
          rules: [
            {
              id: 'r2',
              label: '海外哩程 7.5% 封頂2萬',
              layer: 'base',
              ratePercent: 7.5,
              currencyId: 'miles',
              switchablePlanId: 'travel-plan',
              rewardCap: { amount: 1500, period: 'monthly' }, // 1500 / 7.5% = 20,000
            },
          ],
        },
        {
          id: 'x-rank3-no-switch-miles-fee',
          name: '封頂1萬免切換哩程含手續費卡',
          issuer: '銀行 3',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 1.5,
          rules: [
            {
              id: 'r3',
              label: '海外哩程 7.5% 封頂1萬免切換',
              layer: 'base',
              ratePercent: 7.5,
              currencyId: 'miles',
              rewardCap: { amount: 750, period: 'monthly' }, // 750 / 7.5% = 10,000
            },
          ],
        },
        {
          id: 'w-rank4-switch-points-no-fee',
          name: '封頂1萬需切換等值點數免手續費卡',
          issuer: '銀行 4',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card', 'jkopay'],
          foreignTransactionFeePercent: 1.5,
          foreignFeeWaivedPaymentMethods: ['jkopay'],
          rules: [
            {
              id: 'r4',
              label: '海外點數 3% 封頂1萬',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'line_points',
              switchablePlanId: 'overseas-plan',
              rewardCap: { amount: 300, period: 'monthly' }, // 300 / 3% = 10,000
            },
          ],
        },
        {
          id: 'v-rank5-switch-cash-with-fee',
          name: '封頂1萬需切換現金含手續費卡',
          issuer: '銀行 5',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 1.5,
          rules: [
            {
              id: 'r5',
              label: '海外現金 3% 封頂1萬',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'cashback',
              switchablePlanId: 'overseas-plan',
              rewardCap: { amount: 300, period: 'monthly' },
            },
          ],
        },
        {
          id: 'u-rank6-switch-miles-no-fee',
          name: '封頂1萬需切換哩程免手續費卡',
          issuer: '銀行 6',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 0,
          rules: [
            {
              id: 'r6',
              label: '海外哩程 7.5% 封頂1萬免手續費',
              layer: 'base',
              ratePercent: 7.5,
              currencyId: 'miles',
              switchablePlanId: 'overseas-plan',
              rewardCap: { amount: 750, period: 'monthly' },
            },
          ],
        },
        {
          id: 'a-rank7-switch-miles-with-fee',
          name: '封頂1萬需切換哩程含手續費卡',
          issuer: '銀行 7',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 1.5,
          rules: [
            {
              id: 'r7',
              label: '海外哩程 7.5% 封頂1萬含手續費',
              layer: 'base',
              ratePercent: 7.5,
              currencyId: 'miles',
              switchablePlanId: 'overseas-plan',
              rewardCap: { amount: 750, period: 'monthly' },
            },
          ],
        },
      ],
    };

    const allCardIds = tieCatalog.cards.map((c) => c.id);

    // Without spendAmount: all 7 cards tie at 3.0% effectiveReturnRate
    const noAmountTie = evaluateRewards({
      scenario: foreignScenario,
      catalog: tieCatalog,
      wallet: { cardIds: allCardIds },
      topN: 10,
    });

    expect(noAmountTie.topCombos.map((c) => c.cardId)).toEqual([
      'z-rank1-unlimited',
      'y-rank2-ceiling-20k',
      'x-rank3-no-switch-miles-fee',
      'w-rank4-switch-points-no-fee',
      'v-rank5-switch-cash-with-fee',
      'u-rank6-switch-miles-no-fee',
      'a-rank7-switch-miles-with-fee',
    ]);

    // On card w-rank4, jkopay (waived 0% fee) beats physical_card (1.5% fee) at identical 3% rate
    const rank4 = noAmountTie.topCombos[3]!;
    expect(rank4.paymentMethod).toBe('jkopay');
    expect(rank4.foreignTransactionFeePercent).toBe(0);
    expect(rank4.otherPaymentMethods[0]).toMatchObject({
      paymentMethod: 'physical_card',
      foreignTransactionFeePercent: 1.5,
    });

    // With spendAmount = 10,000: all 7 cards tie at NT$300 estimatedRewardTwd -> same tie-break order!
    const amountTie = evaluateRewards({
      scenario: foreignScenario,
      catalog: tieCatalog,
      wallet: { cardIds: allCardIds },
      spendAmount: 10000,
      topN: 10,
    });
    expect(amountTie.topCombos.every((c) => c.estimatedRewardTwd === 300)).toBe(
      true,
    );
    expect(amountTie.topCombos.map((c) => c.cardId)).toEqual([
      'z-rank1-unlimited',
      'y-rank2-ceiling-20k',
      'x-rank3-no-switch-miles-fee',
      'w-rank4-switch-points-no-fee',
      'v-rank5-switch-cash-with-fee',
      'u-rank6-switch-miles-no-fee',
      'a-rank7-switch-miles-with-fee',
    ]);
  });

  it('computes the best unowned catalog combo without mixing unowned cards into wallet Top 3', () => {
    const partialWallet: Wallet = {
      cardIds: ['card-b', 'card-c'],
    };

    const result = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: sampleCatalog,
      wallet: partialWallet,
    });

    // Top 3 strictly contains only cards in wallet
    expect(result.topCombos.map((combo) => combo.cardId)).toEqual([
      'card-b',
      'card-c',
    ]);

    // Unowned best combo picks the highest-rate card outside wallet (card-unowned 10% beats card-a 3.5%)
    expect(result.unownedBestCombo).toMatchObject({
      cardId: 'card-unowned',
      cardName: '未持有神卡',
      issuer: '銀行 E',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 10,
      currencyId: 'cashback',
      currencyName: '刷卡金',
    });

    // When all catalog cards are owned, unownedBestCombo is null
    const fullWallet: Wallet = {
      cardIds: sampleCatalog.cards.map((card) => card.id),
    };
    const fullResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: sampleCatalog,
      wallet: fullWallet,
    });
    expect(fullResult.unownedBestCombo).toBeNull();
  });
});

describe('Core Domain Seam: Wallet persistence and operations', () => {
  it('loads uninitialized empty wallet on empty or malformed storage and round-trips saved wallet state', () => {
    const emptyStorage = createMemoryStorage();
    expect(loadWalletState(emptyStorage)).toEqual({
      wallet: { cardIds: [] },
      isInitialized: false,
    });

    const corruptStorage = createMemoryStorage({
      [WALLET_STORAGE_KEY]: '{not valid json',
    });
    expect(loadWalletState(corruptStorage)).toEqual({
      wallet: { cardIds: [] },
      isInitialized: false,
    });

    saveWalletState(emptyStorage, {
      wallet: { cardIds: ['card-a', 'card-c', 'card-a'] },
      isInitialized: true,
    });
    expect(loadWalletState(emptyStorage)).toEqual({
      wallet: { cardIds: ['card-a', 'card-c'] },
      isInitialized: true,
    });
  });

  it('toggles cards in and out of wallet immutably and resolves sample wallet against catalog', () => {
    const initial: Wallet = { cardIds: ['card-a'] };

    const afterAdd = toggleCardInWallet(initial, 'card-b');
    expect(afterAdd.cardIds).toEqual(['card-a', 'card-b']);
    expect(initial.cardIds).toEqual(['card-a']);

    const afterRemove = toggleCardInWallet(afterAdd, 'card-a');
    expect(afterRemove.cardIds).toEqual(['card-b']);

    // Preferred IDs filtered to those present in catalog
    expect(
      resolveSampleWallet(sampleCatalog, ['card-a', 'missing-card', 'card-c']),
    ).toEqual({
      cardIds: ['card-a', 'card-c'],
    });

    // Falls back to all catalog cards when none of preferred IDs exist in custom catalog
    expect(
      resolveSampleWallet(sampleCatalog, ['non-existent-1', 'non-existent-2']),
    ).toEqual({
      cardIds: ['card-a', 'card-b', 'card-c', 'card-d', 'card-unowned'],
    });
  });

  it('searches card catalog by name, issuer, case-insensitive and space-tolerant queries', () => {
    expect(searchCardCatalog(SEED_CARD_CATALOG, '')).toHaveLength(
      SEED_CARD_CATALOG.cards.length,
    );
    expect(searchCardCatalog(SEED_CARD_CATALOG, '   ')).toHaveLength(
      SEED_CARD_CATALOG.cards.length,
    );

    expect(
      searchCardCatalog(SEED_CARD_CATALOG, 'cube').map((c) => c.id),
    ).toEqual(['cathay-cube']);

    expect(
      searchCardCatalog(SEED_CARD_CATALOG, '台新').map((c) => c.id),
    ).toEqual(['taishin-gogo']);

    // Space-tolerant match: 'j卡' matches '台北富邦 J 卡'
    expect(
      searchCardCatalog(SEED_CARD_CATALOG, 'j卡').map((c) => c.id),
    ).toEqual(['fubon-j']);

    // Multi-token match across issuer and card name
    expect(
      searchCardCatalog(SEED_CARD_CATALOG, '玉山 uni').map((c) => c.id),
    ).toEqual(['esun-unicard']);

    expect(searchCardCatalog(SEED_CARD_CATALOG, '不存在的卡片')).toEqual([]);
  });

  it('summarizes card rule validity dates and detects expired rules against clock', () => {
    const singleRangeCard: CardDefinition = {
      id: 'single-range',
      name: '單一效期卡',
      issuer: '測試銀行',
      version: 1,
      verifiedAt: '2026-01-01',
      supportedPaymentMethods: ['physical_card'],
      rules: [
        {
          id: 'r-1',
          label: '一般回饋',
          layer: 'base',
          ratePercent: 1,
          currencyId: 'cashback',
          validity: { validFrom: '2026-01-01', validTo: '2026-06-30' },
        },
      ],
    };

    expect(
      summarizeCardRuleValidity(
        singleRangeCard,
        createFixedClock('2026-06-30T23:59:59Z'),
      ),
    ).toMatchObject({
      summaryText: '2026-01-01 ~ 2026-06-30',
      earliestValidFrom: '2026-01-01',
      earliestValidTo: '2026-06-30',
      latestValidTo: '2026-06-30',
      hasExpiredRule: false,
    });

    expect(
      summarizeCardRuleValidity(
        singleRangeCard,
        createFixedClock('2026-07-01T00:00:00Z'),
      ),
    ).toMatchObject({
      summaryText: '2026-01-01 ~ 2026-06-30',
      hasExpiredRule: true,
    });

    const multiRangeCard: CardDefinition = {
      ...singleRangeCard,
      id: 'multi-range',
      rules: [
        {
          id: 'r-1',
          label: '上半年度加碼',
          layer: 'bonus',
          ratePercent: 3,
          currencyId: 'cashback',
          validity: { validFrom: '2026-01-01', validTo: '2026-06-30' },
        },
        {
          id: 'r-2',
          label: '全年度基本',
          layer: 'base',
          ratePercent: 1,
          currencyId: 'cashback',
          validity: { validFrom: '2026-01-01', validTo: '2026-12-31' },
        },
      ],
    };

    expect(
      summarizeCardRuleValidity(
        multiRangeCard,
        createFixedClock('2026-07-01T00:00:00Z'),
      ),
    ).toMatchObject({
      summaryText: '最早至 2026-06-30（最晚至 2026-12-31）',
      earliestValidTo: '2026-06-30',
      latestValidTo: '2026-12-31',
      hasExpiredRule: true,
    });

    const undatedCard: CardDefinition = {
      ...singleRangeCard,
      id: 'undated',
      rules: [
        {
          id: 'r-undated',
          label: '無效期規則',
          layer: 'base',
          ratePercent: 1,
          currencyId: 'cashback',
        },
      ],
    };

    expect(
      summarizeCardRuleValidity(
        undatedCard,
        createFixedClock('2026-06-15T12:00:00Z'),
      ),
    ).toMatchObject({
      summaryText: '未設定效期',
      hasExpiredRule: false,
    });
  });
});
