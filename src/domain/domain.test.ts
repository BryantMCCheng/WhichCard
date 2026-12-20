import { describe, expect, it } from 'vitest';
import { SAMPLE_WALLET, SEED_CARD_CATALOG } from '../data';
import {
  createFixedClock,
  createMemoryStorage,
  evaluateRewards,
  getQuickShortcuts,
  loadWalletState,
  resolveSampleWallet,
  saveWalletState,
  searchCardCatalog,
  searchScenarios,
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

  it('supports two-tier curated merchant category inheritance, merchant-specific bonuses, and rule-level merchant exclusions', () => {
    const merchantCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-07-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [domesticDiningScenario],
      merchants: [
        {
          id: 'starbucks',
          name: '星巴克',
          aliases: ['星巴克', 'starbucks', 'sbux'],
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'dining-category-card',
          name: '餐飲類別卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'a-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'a-dining',
              label: '餐飲加碼',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 3,
              currencyId: 'cashback',
              categories: ['dining'],
            },
          ],
        },
        {
          id: 'starbucks-partner-card',
          name: '星巴克專屬卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card', 'line_pay'],
          rules: [
            {
              id: 'b-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'b-sbux',
              label: '星巴克 LINE Pay 5%',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 5,
              currencyId: 'cashback',
              merchantIds: ['starbucks'],
              paymentMethods: ['line_pay'],
            },
          ],
        },
        {
          id: 'dining-except-sbux-card',
          name: '餐飲排除星巴克卡',
          issuer: '銀行 C',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'c-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'c-dining-no-sbux',
              label: '餐飲 4%（不含星巴克）',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 4,
              currencyId: 'cashback',
              categories: ['dining'],
              excludedMerchantIds: ['starbucks'],
            },
          ],
        },
      ],
    };

    const starbucksScenario: SpendingScenario = {
      id: 'merchant:starbucks',
      label: '星巴克',
      category: 'dining',
      region: 'domestic',
      channel: 'in_person',
      merchantId: 'starbucks',
    };

    const wallet: Wallet = {
      cardIds: [
        'dining-category-card',
        'starbucks-partner-card',
        'dining-except-sbux-card',
      ],
    };

    const starbucksResult = evaluateRewards({
      scenario: starbucksScenario,
      catalog: merchantCatalog,
      wallet,
    });

    expect(starbucksResult.resolvedMerchant?.id).toBe('starbucks');
    expect(starbucksResult.topCombos).toHaveLength(3);
    // #1 Starbucks dedicated rule: 5%
    expect(starbucksResult.topCombos[0]).toMatchObject({
      cardId: 'starbucks-partner-card',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 5,
    });
    // #2 Category inheritance: dining -> 3%
    expect(starbucksResult.topCombos[1]).toMatchObject({
      cardId: 'dining-category-card',
      effectiveReturnRate: 3,
    });
    // #3 Excluded merchant rule skipped, falls back to base 1%
    expect(starbucksResult.topCombos[2]).toMatchObject({
      cardId: 'dining-except-sbux-card',
      effectiveReturnRate: 1,
    });

    // Generic domestic dining should NOT match Starbucks-only rule, and DOES match dining-except-sbux 4%
    const genericDiningResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: merchantCatalog,
      wallet,
    });
    expect(genericDiningResult.topCombos[0]).toMatchObject({
      cardId: 'dining-except-sbux-card',
      effectiveReturnRate: 4,
    });
    expect(genericDiningResult.topCombos[2]).toMatchObject({
      cardId: 'starbucks-partner-card',
      effectiveReturnRate: 1,
    });
  });

  it('filters out payment combos violating Merchant Payment Acceptance (PX Mart, 7-11, Costco)', () => {
    const acceptanceCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-07-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [],
      merchants: [
        {
          id: 'px-mart',
          name: '全聯福利中心',
          aliases: ['全聯', 'px'],
          category: 'supermarket',
          region: 'domestic',
          channel: 'in_person',
          paymentAcceptance: {
            acceptedPaymentMethods: ['physical_card', 'pxpay'],
            acceptedPhysicalIssuers: ['國泰世華', '玉山銀行'],
            note: '僅收合作銀行實體卡與全支付，不收 LINE Pay',
          },
        },
        {
          id: 'seven-eleven',
          name: '7-ELEVEN',
          aliases: ['7-11', '711', '小七'],
          category: 'convenience_store',
          region: 'domestic',
          channel: 'in_person',
          paymentAcceptance: {
            acceptedPaymentMethods: [
              'physical_card',
              'apple_pay',
              'google_pay',
              'line_pay',
              'jkopay',
            ],
            acceptedPhysicalIssuers: ['國泰世華', '玉山銀行'],
            note: '實體卡限合作銀行',
          },
        },
        {
          id: 'costco',
          name: '好市多',
          aliases: ['costco', '好市多'],
          category: 'supermarket',
          region: 'domestic',
          channel: 'in_person',
          paymentAcceptance: {
            acceptedPaymentMethods: ['physical_card', 'apple_pay', 'google_pay'],
            acceptedIssuers: ['台北富邦'],
            acceptedCardIds: ['fubon-costco'],
            note: '僅限台北富邦 Costco 聯名卡',
          },
        },
      ],
      cards: [
        {
          id: 'cathay-card',
          name: '國泰卡',
          issuer: '國泰世華',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card', 'line_pay'],
          rules: [
            {
              id: 'cathay-phys',
              label: '實體 2%',
              layer: 'base',
              ratePercent: 2,
              currencyId: 'cashback',
              paymentMethods: ['physical_card'],
            },
            {
              id: 'cathay-lp',
              label: 'LINE Pay 10%',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 10,
              currencyId: 'cashback',
              paymentMethods: ['line_pay'],
            },
          ],
        },
        {
          id: 'hsbc-card',
          name: '匯豐卡',
          issuer: '匯豐銀行',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card', 'line_pay'],
          rules: [
            {
              id: 'hsbc-phys',
              label: '實體 8%',
              layer: 'base',
              ratePercent: 8,
              currencyId: 'cashback',
              paymentMethods: ['physical_card'],
            },
            {
              id: 'hsbc-lp',
              label: 'LINE Pay 2%',
              layer: 'base',
              ratePercent: 2,
              currencyId: 'cashback',
              paymentMethods: ['line_pay'],
            },
          ],
        },
        {
          id: 'fubon-j',
          name: '富邦 J 卡',
          issuer: '台北富邦',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'fj-base',
              label: '一般 5%',
              layer: 'base',
              ratePercent: 5,
              currencyId: 'cashback',
            },
          ],
        },
        {
          id: 'fubon-costco',
          name: '富邦 Costco 聯名卡',
          issuer: '台北富邦',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card', 'line_pay'],
          rules: [
            {
              id: 'fc-phys',
              label: '好市多賣場 2%',
              layer: 'base',
              ratePercent: 2,
              currencyId: 'cashback',
              paymentMethods: ['physical_card'],
            },
            {
              id: 'fc-lp',
              label: 'LINE Pay 9%',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 9,
              currencyId: 'cashback',
              paymentMethods: ['line_pay'],
            },
          ],
        },
      ],
    };

    const wallet: Wallet = {
      cardIds: ['cathay-card', 'hsbc-card', 'fubon-j', 'fubon-costco'],
    };

    // PX Mart: LINE Pay rejected everywhere; non-partner HSBC & Fubon physical cards rejected
    const pxResult = evaluateRewards({
      scenario: {
        id: 'merchant:px-mart',
        label: '全聯福利中心',
        category: 'supermarket',
        region: 'domestic',
        channel: 'in_person',
        merchantId: 'px-mart',
      },
      catalog: acceptanceCatalog,
      wallet,
    });
    expect(pxResult.topCombos).toHaveLength(1);
    expect(pxResult.topCombos[0]).toMatchObject({
      cardId: 'cathay-card',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
    });
    expect(pxResult.paymentAcceptance?.note).toContain('全支付');

    // 7-11: HSBC physical card rejected (non-partner), but HSBC LINE Pay (2%) accepted; Cathay LINE Pay (10%) accepted
    const sevenResult = evaluateRewards({
      scenario: {
        id: 'merchant:seven-eleven',
        label: '7-ELEVEN',
        category: 'convenience_store',
        region: 'domestic',
        channel: 'in_person',
        merchantId: 'seven-eleven',
      },
      catalog: acceptanceCatalog,
      wallet,
    });
    expect(sevenResult.topCombos.map((c) => [c.cardId, c.paymentMethod])).toEqual([
      ['cathay-card', 'line_pay'],
      ['fubon-costco', 'line_pay'],
      ['hsbc-card', 'line_pay'],
    ]);

    // Costco: ONLY fubon-costco via physical_card/apple_pay/google_pay (fubon-j & LINE Pay filtered out)
    const costcoResult = evaluateRewards({
      scenario: {
        id: 'merchant:costco',
        label: '好市多',
        category: 'supermarket',
        region: 'domestic',
        channel: 'in_person',
        merchantId: 'costco',
      },
      catalog: acceptanceCatalog,
      wallet,
    });
    expect(costcoResult.topCombos).toHaveLength(1);
    expect(costcoResult.topCombos[0]).toMatchObject({
      cardId: 'fubon-costco',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
    });
  });

  it('zeros out general base rewards under General Spend Exclusion while keeping dedicated bonuses and distinguishing from Merchant Payment Acceptance', () => {
    const exclusionCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-07-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'tree_points', name: '小樹點', defaultTwdValue: 1, unitLabel: '點' },
      ],
      scenarios: [
        {
          id: 'domestic_utilities',
          label: '水電瓦斯繳費',
          category: 'utilities',
          region: 'domestic',
          channel: 'online',
          generalSpendExclusion: {
            reason: '公共事業水電瓦斯代繳排除一般消費基本回饋',
          },
        },
      ],
      merchants: [
        {
          id: 'px-mart',
          name: '全聯福利中心',
          aliases: ['全聯', 'px'],
          category: 'supermarket',
          region: 'domestic',
          channel: 'in_person',
          generalSpendExclusion: {
            reason: '全聯福利中心消費排除一般消費基本回饋',
          },
          paymentAcceptance: {
            acceptedPaymentMethods: ['physical_card', 'pxpay'],
            acceptedPhysicalIssuers: ['國泰世華', '台北富邦'],
          },
        },
        {
          id: 'seven-eleven',
          name: '7-ELEVEN',
          aliases: ['7-11', '711'],
          category: 'convenience_store',
          region: 'domestic',
          channel: 'in_person',
          generalSpendExclusion: {
            paymentMethods: ['physical_card', 'apple_pay', 'google_pay'],
            reason: '超商實體刷卡排除一般消費基本回饋',
          },
          paymentAcceptance: {
            acceptedPaymentMethods: [
              'physical_card',
              'apple_pay',
              'google_pay',
              'line_pay',
              'jkopay',
            ],
            acceptedPhysicalIssuers: ['國泰世華', '台北富邦', '玉山銀行'],
          },
        },
      ],
      cards: [
        {
          id: 'cube-dedicated',
          name: '國泰專屬卡',
          issuer: '國泰世華',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'cube-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 0.3,
              currencyId: 'tree_points',
            },
            {
              id: 'cube-px-additive',
              label: '全聯專屬加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 2,
              currencyId: 'tree_points',
              merchantIds: ['px-mart'],
            },
          ],
        },
        {
          id: 'fubon-general',
          name: '富邦一般卡',
          issuer: '台北富邦',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card', 'online_card', 'line_pay'],
          rules: [
            {
              id: 'fg-base',
              label: '國內一般回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
            {
              id: 'fg-generic-linepay',
              label: '一般 LINE Pay 加碼',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 2.8,
              currencyId: 'cashback',
              regions: ['domestic'],
              paymentMethods: ['line_pay'],
            },
          ],
        },
        {
          id: 'hsbc-nonpartner',
          name: '匯豐非合作卡',
          issuer: '匯豐銀行',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'hsbc-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
          ],
        },
        {
          id: 'esun-cvs-and-util',
          name: '玉山超商繳費卡',
          issuer: '玉山銀行',
          version: 1,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card', 'online_card', 'line_pay'],
          rules: [
            {
              id: 'esun-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
            {
              id: 'esun-cvs-lp',
              label: '超商 LINE Pay 加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 2.5,
              currencyId: 'cashback',
              categories: ['convenience_store'],
              paymentMethods: ['line_pay'],
            },
            {
              id: 'esun-util',
              label: '水電繳費專屬 1.5%',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 1.5,
              currencyId: 'cashback',
              categories: ['utilities'],
            },
          ],
        },
      ],
    };

    // 1) PX Mart: cube gets 2% (0.3% base excluded even for additive bonus);
    // fubon-general is accepted physically but drops to 0% (generalSpendExcluded: true);
    // hsbc-nonpartner is completely filtered out by Merchant Payment Acceptance!
    const pxResult = evaluateRewards({
      scenario: {
        id: 'merchant:px-mart',
        label: '全聯福利中心',
        category: 'supermarket',
        region: 'domestic',
        channel: 'in_person',
        merchantId: 'px-mart',
      },
      catalog: exclusionCatalog,
      wallet: {
        cardIds: ['cube-dedicated', 'fubon-general', 'hsbc-nonpartner'],
      },
    });
    expect(pxResult.generalSpendExclusion?.reason).toContain('全聯');
    expect(pxResult.topCombos).toHaveLength(2);
    expect(pxResult.topCombos[0]).toMatchObject({
      cardId: 'cube-dedicated',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
      matchedRuleIds: ['cube-px-additive'],
    });
    expect(pxResult.topCombos[0]?.generalSpendExcluded).toBeFalsy();
    expect(pxResult.topCombos[1]).toMatchObject({
      cardId: 'fubon-general',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 0,
      matchedRuleIds: [],
      generalSpendExcluded: true,
    });

    // 2) 7-11 physical-only card (cube-dedicated has no 7-11 rule) drops to 0% on physical_card,
    // while esun via LINE Pay (not excluded by 7-11 physical-card exclusion) earns 1% + 2.5% = 3.5%
    const sevenResult = evaluateRewards({
      scenario: {
        id: 'merchant:seven-eleven',
        label: '7-ELEVEN',
        category: 'convenience_store',
        region: 'domestic',
        channel: 'in_person',
        merchantId: 'seven-eleven',
      },
      catalog: exclusionCatalog,
      wallet: { cardIds: ['cube-dedicated', 'esun-cvs-and-util'] },
    });
    expect(sevenResult.topCombos[0]).toMatchObject({
      cardId: 'esun-cvs-and-util',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 3.5,
    });
    expect(sevenResult.topCombos[1]).toMatchObject({
      cardId: 'cube-dedicated',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 0,
      generalSpendExcluded: true,
    });

    // 3) Utilities: generic base & generic LINE Pay bonus both excluded -> 0%, dedicated utilities rule -> 1.5%
    const utilResult = evaluateRewards({
      scenario: exclusionCatalog.scenarios[0]!,
      catalog: exclusionCatalog,
      wallet: { cardIds: ['fubon-general', 'esun-cvs-and-util'] },
    });
    expect(utilResult.topCombos[0]).toMatchObject({
      cardId: 'esun-cvs-and-util',
      effectiveReturnRate: 1.5,
    });
    expect(utilResult.topCombos[0]?.generalSpendExcluded).toBeFalsy();
    expect(utilResult.topCombos[1]).toMatchObject({
      cardId: 'fubon-general',
      effectiveReturnRate: 0,
      matchedRuleIds: [],
      generalSpendExcluded: true,
    });
  });

  it('restricts evaluated combos to the selected paymentMethodFilter when provided', () => {
    const wallet: Wallet = {
      cardIds: ['card-a', 'card-b', 'card-c', 'card-d'],
    };

    const physicalOnly = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: sampleCatalog,
      wallet,
      paymentMethodFilter: 'physical_card',
    });
    expect(physicalOnly.topCombos).toHaveLength(3);
    expect(
      physicalOnly.topCombos.every((c) => c.paymentMethod === 'physical_card'),
    ).toBe(true);
    expect(physicalOnly.topCombos.map((c) => [c.cardId, c.effectiveReturnRate])).toEqual([
      ['card-b', 3],
      ['card-c', 2],
      ['card-a', 1],
    ]);

    const linePayOnly = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: sampleCatalog,
      wallet,
      paymentMethodFilter: 'line_pay',
    });
    expect(linePayOnly.topCombos).toHaveLength(1);
    expect(linePayOnly.topCombos[0]).toMatchObject({
      cardId: 'card-a',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 3.5,
    });
  });
});

describe('Core Domain Seam: searchScenarios & getQuickShortcuts', () => {
  it('matches curated Taiwan merchants via Chinese, English, normalized, and typo-tolerant fuzzy aliases', () => {
    const res711 = searchScenarios('711', SEED_CARD_CATALOG);
    expect(res711.matches[0]?.merchant?.id).toBe('seven-eleven');
    expect(res711.matches[0]?.scenario.category).toBe('convenience_store');

    const resXiaoQi = searchScenarios('小七', SEED_CARD_CATALOG);
    expect(resXiaoQi.matches[0]?.merchant?.id).toBe('seven-eleven');

    const resPx = searchScenarios('px', SEED_CARD_CATALOG);
    expect(resPx.matches[0]?.merchant?.id).toBe('px-mart');
    expect(resPx.matches[0]?.scenario.category).toBe('supermarket');

    const resJp = searchScenarios('jp', SEED_CARD_CATALOG);
    expect(resJp.matches[0]?.merchant?.id).toBe('japan-in-store');
    expect(resJp.matches[0]?.scenario.region).toBe('foreign');
    expect(resJp.matches[0]?.scenario.channel).toBe('in_person');

    const resTypo = searchScenarios('starbuks', SEED_CARD_CATALOG);
    expect(resTypo.matches[0]?.merchant?.id).toBe('starbucks');

    const resCompact = searchScenarios('ubereats', SEED_CARD_CATALOG);
    expect(resCompact.matches[0]?.merchant?.id).toBe('uber-eats');

    const resShopee = searchScenarios('蝦皮', SEED_CARD_CATALOG);
    expect(resShopee.matches[0]?.merchant?.id).toBe('shopee');
    expect(resShopee.matches[0]?.scenario.channel).toBe('online');

    const resCostco = searchScenarios('好市多', SEED_CARD_CATALOG);
    expect(resCostco.matches[0]?.merchant?.id).toBe('costco');
  });

  it('offers smart category-level fallback scenarios when searching an unknown merchant name', () => {
    const ramenRes = searchScenarios('巷口拉麵', SEED_CARD_CATALOG);
    expect(ramenRes.matches).toEqual([]);
    expect(ramenRes.fallbackScenarios.length).toBeGreaterThanOrEqual(2);
    expect(ramenRes.fallbackScenarios[0]?.id).toBe('domestic_dining');
    expect(ramenRes.fallbackScenarios[1]?.id).toBe('domestic_general');

    const unknownRes = searchScenarios('某間神秘無名小店', SEED_CARD_CATALOG);
    expect(unknownRes.matches).toEqual([]);
    expect(unknownRes.fallbackScenarios.length).toBeGreaterThanOrEqual(2);
    expect(unknownRes.fallbackScenarios[0]?.id).toBe('domestic_general');
  });

  it('returns high-frequency 1-tap quick shortcuts for the seed catalog and falls back to catalog.scenarios for minimal custom catalogs', () => {
    const seedShortcuts = getQuickShortcuts(SEED_CARD_CATALOG);
    const shortcutLabels = seedShortcuts.map((s) => s.shortcutLabel ?? s.label);

    expect(shortcutLabels).toEqual(
      expect.arrayContaining([
        '國內一般消費',
        '國內餐飲',
        '網購消費',
        '超商消費',
        '全聯',
        '日本實體',
        '加油',
        '交通',
      ]),
    );

    const customShortcuts = getQuickShortcuts(sampleCatalog);
    expect(customShortcuts).toEqual(sampleCatalog.scenarios);
  });

  it('enforces Merchant Payment Acceptance and General Spend Exclusion on curated seed merchants (PX Mart, 7-11, Costco)', () => {
    const pxScenario = searchScenarios('px', SEED_CARD_CATALOG).matches[0]!
      .scenario;
    const pxEval = evaluateRewards({
      scenario: pxScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(pxEval.topCombos[0]).toMatchObject({
      cardId: 'cathay-cube',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
    });
    expect(pxEval.topCombos.every((c) => c.paymentMethod !== 'line_pay')).toBe(
      true,
    );
    expect(pxEval.topCombos[1]?.effectiveReturnRate).toBe(0);
    expect(pxEval.topCombos[1]?.generalSpendExcluded).toBe(true);

    const sevenScenario = searchScenarios('711', SEED_CARD_CATALOG).matches[0]!
      .scenario;
    const sevenPhysEval = evaluateRewards({
      scenario: sevenScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      paymentMethodFilter: 'physical_card',
    });
    expect(sevenPhysEval.topCombos[0]).toMatchObject({
      cardId: 'cathay-cube',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
    });
    expect(sevenPhysEval.topCombos[1]?.effectiveReturnRate).toBe(0);
    expect(sevenPhysEval.topCombos[1]?.generalSpendExcluded).toBe(true);

    const costcoScenario = searchScenarios('costco', SEED_CARD_CATALOG)
      .matches[0]!.scenario;
    const costcoEval = evaluateRewards({
      scenario: costcoScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(costcoEval.topCombos).toEqual([]);
  });
});

describe('Core Domain Seam: Unowned catalog reference', () => {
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
