import { describe, expect, it } from 'vitest';
import { SAMPLE_WALLET, SEED_CARD_CATALOG } from '../data';
import {
  BACKUP_FORMAT_VERSION,
  CAP_PERIOD_LABELS,
  CARD_QUALIFICATIONS_STORAGE_KEY,
  CUSTOM_CARDS_STORAGE_KEY,
  RULE_OVERRIDES_STORAGE_KEY,
  applyBackup,
  createBackupPayload,
  createFixedClock,
  createMemoryStorage,
  deduplicateCardIds,
  deleteCustomCard,
  evaluateRewards,
  getQuickShortcuts,
  listCurrencyValuations,
  loadCardQualifications,
  loadCurrencyValuations,
  loadCustomCards,
  loadPinnedScenarios,
  loadRuleOverrides,
  loadSearchHistory,
  loadWalletState,
  parseAndValidateBackup,
  recordSearchHistory,
  resetRuleOverride,
  resolveCardQualifications,
  resolveCurrencyValuations,
  resolveEffectiveCatalog,
  resolvePricingMode,
  resolveSampleWallet,
  saveCardQualifications,
  saveCurrencyValuations,
  saveCustomCards,
  savePinnedScenarios,
  saveRuleOverrides,
  saveSearchHistory,
  saveWalletState,
  searchCardCatalog,
  searchScenarios,
  serializeBackup,
  setCurrencyValuation,
  summarizeCardRuleValidity,
  toIsoDate,
  toggleCardInWallet,
  toggleCardQualification,
  togglePinnedScenario,
  upsertCustomCard,
  upsertRuleOverride,
  validateCardDefinition,
  VALUATIONS_STORAGE_KEY,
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
      cardName: '永豐 SPORT 卡',
      paymentMethod: 'apple_pay',
      effectiveReturnRate: 5,
      currencyName: '豐點',
    });

    const onlineResult = evaluateRewards({
      scenario: online!,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(onlineResult.topCombos[0]).toMatchObject({
      cardName: '永豐 SPORT 卡',
      paymentMethod: 'apple_pay',
      effectiveReturnRate: 5,
      currencyName: '豐點',
    });

    const cvsResult = evaluateRewards({
      scenario: cvs!,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(cvsResult.topCombos[0]).toMatchObject({
      cardName: '玉山 U Bear 信用卡',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 3,
      currencyName: '刷卡金',
    });

    const foreignResult = evaluateRewards({
      scenario: foreign!,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
    });
    expect(foreignResult.topCombos[0]).toMatchObject({
      cardName: '永豐 SPORT 卡',
      paymentMethod: 'apple_pay',
      effectiveReturnRate: 5,
      currencyName: '豐點',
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
    ).toEqual(['taishin-richart']);

    // Space-tolerant match: 'j卡' matches '台北富邦 J 卡' and '樂天 Panda J 卡'
    expect(
      searchCardCatalog(SEED_CARD_CATALOG, 'j卡').map((c) => c.id),
    ).toEqual(['fubon-j', 'rakuten-pandaj']);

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

describe('Core Domain Seam: Layered reward engine, cap overflow, min spend, and tie-breaking', () => {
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

  it('evaluates per-spend-unit (每 N 元 1 哩／點) rules with valuation conversion, spend ceiling, cap truncation, base overflow, and mixed pricing layers', () => {
    const milesCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'tree_points', name: '小樹點', defaultTwdValue: 1, unitLabel: '點' },
        { id: 'miles', name: '航空哩程', defaultTwdValue: 0.4, unitLabel: '哩' },
      ],
      scenarios: [domesticDiningScenario],
      cards: [
        {
          id: 'miles-18-unlimited',
          name: '旅人哩程卡',
          issuer: '匯豐銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'm18-base',
              label: '國內一般每 18 元 1 哩',
              layer: 'base',
              pricingMode: 'per_spend_unit',
              spendPerUnitTwd: 18,
              currencyId: 'miles',
            },
          ],
        },
        {
          id: 'miles-capped-replace',
          name: '飛航加碼哩程卡',
          issuer: '星展銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'mcr-base',
              label: '一般每 18 元 1 哩',
              layer: 'base',
              pricingMode: 'per_spend_unit',
              spendPerUnitTwd: 18,
              currencyId: 'miles',
            },
            {
              id: 'mcr-bonus',
              label: '指定餐飲每 10 元 1 哩',
              layer: 'bonus',
              bonusMode: 'replace',
              pricingMode: 'per_spend_unit',
              spendPerUnitTwd: 10,
              currencyId: 'miles',
              rewardCap: { amount: 500, period: 'monthly' },
            },
          ],
        },
        {
          id: 'mixed-pricing-card',
          name: '混合計價卡',
          issuer: '測試銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'mix-base',
              label: '一般基本 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'mix-miles',
              label: '餐飲加碼每 20 元 1 哩',
              layer: 'bonus',
              bonusMode: 'additive',
              spendPerUnitTwd: 20,
              currencyId: 'miles',
              rewardCap: { amount: 500, period: 'monthly' },
            },
          ],
        },
        {
          id: 'cash-250-card',
          name: '現金 2.5% 卡',
          issuer: '銀行 C',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'c25-base',
              label: '一般 2.5%',
              layer: 'base',
              ratePercent: 2.5,
              currencyId: 'cashback',
            },
          ],
        },
        {
          id: 'points-per-spend-card',
          name: '每 25 元 1 點滿額卡',
          issuer: '銀行 P',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'pps-bonus',
              label: '滿 2,000 每 25 元 1 點',
              layer: 'bonus',
              bonusMode: 'replace',
              pricingMode: 'per_spend_unit',
              spendPerUnitTwd: 25,
              currencyId: 'tree_points',
              rewardCap: { amount: 400, period: 'monthly' },
              minSpendTwd: 2000,
            },
          ],
        },
      ],
    };

    // 1) Headline rates at default valuations (miles = NT$0.4, tree_points = NT$1):
    // miles-18-unlimited: (100 * 0.4) / 18 = 2.2222%, unlimited
    // miles-capped-replace: (100 * 0.4) / 10 = 4%, spendCeilingTwd = 500 * 10 = 5,000
    // mixed-pricing-card: 1% + (100 * 0.4) / 20 = 3%, spendCeilingTwd = 500 * 20 = 10,000
    // cash-250-card: 2.5%
    const defaultHeadline = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet: {
        cardIds: [
          'miles-18-unlimited',
          'miles-capped-replace',
          'mixed-pricing-card',
          'cash-250-card',
        ],
      },
      topN: 4,
    });

    expect(defaultHeadline.topCombos.map((c) => c.cardId)).toEqual([
      'miles-capped-replace',
      'mixed-pricing-card',
      'cash-250-card',
      'miles-18-unlimited',
    ]);

    expect(defaultHeadline.topCombos[0]).toMatchObject({
      cardId: 'miles-capped-replace',
      effectiveReturnRate: 4,
      spendCeilingTwd: 5000,
      currencyId: 'miles',
      currencyName: '航空哩程',
      currencyUnitLabel: '哩',
    });
    expect(defaultHeadline.topCombos[0]!.ruleBreakdowns[0]).toMatchObject({
      ruleId: 'mcr-bonus',
      pricingMode: 'per_spend_unit',
      spendPerUnitTwd: 10,
      effectiveRatePercent: 4,
      spendCeilingTwd: 5000,
      currencyUnitLabel: '哩',
    });

    expect(defaultHeadline.topCombos[3]).toMatchObject({
      cardId: 'miles-18-unlimited',
      effectiveReturnRate: 2.2222,
      spendCeilingTwd: null,
      currencyUnitLabel: '哩',
    });
    expect(defaultHeadline.topCombos[3]!.ruleBreakdowns[0]).toMatchObject({
      pricingMode: 'per_spend_unit',
      spendPerUnitTwd: 18,
      effectiveRatePercent: 2.2222,
      spendCeilingTwd: null,
    });

    // 2) Raising miles valuation to NT$0.6:
    // miles-18-unlimited becomes (100 * 0.6) / 18 = 3.3333%, overtaking cash-250-card (2.5%)!
    const raisedValuation = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet: { cardIds: ['miles-18-unlimited', 'cash-250-card'] },
      valuations: { miles: 0.6 },
    });
    expect(raisedValuation.topCombos.map((c) => c.cardId)).toEqual([
      'miles-18-unlimited',
      'cash-250-card',
    ]);
    expect(raisedValuation.topCombos[0]!.effectiveReturnRate).toBe(3.3333);

    // 3) Spend amount = 23,000 on miles-capped-replace (default miles = 0.4):
    // First 5,000 @ 10元/哩 = 500 哩 (NT$200, capped) + overflow 18,000 @ 18元/哩 = 1,000 哩 (NT$400)
    // Total = 1,500 哩, NT$600, effectiveReturnRate = roundRate(600 / 23000 * 100) = 2.6087%
    const overflowResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet: { cardIds: ['miles-capped-replace', 'miles-18-unlimited'] },
      spendAmount: 23000,
    });
    expect(overflowResult.topCombos[0]).toMatchObject({
      cardId: 'miles-capped-replace',
      estimatedRewardUnits: 1500,
      estimatedRewardTwd: 600,
      effectiveReturnRate: 2.6087,
      headlineReturnRate: 4,
      estimatedRewardsByCurrency: [
        {
          currencyId: 'miles',
          currencyName: '航空哩程',
          currencyUnitLabel: '哩',
          units: 1500,
          twd: 600,
        },
      ],
    });
    expect(overflowResult.topCombos[0]!.ruleBreakdowns).toEqual([
      expect.objectContaining({
        ruleId: 'mcr-bonus',
        pricingMode: 'per_spend_unit',
        spendPerUnitTwd: 10,
        appliedSpendTwd: 5000,
        estimatedRewardUnits: 500,
        estimatedRewardTwd: 200,
        isCapped: true,
      }),
      expect.objectContaining({
        ruleId: 'mcr-base',
        pricingMode: 'per_spend_unit',
        spendPerUnitTwd: 18,
        appliedSpendTwd: 18000,
        estimatedRewardUnits: 1000,
        estimatedRewardTwd: 400,
        isCapped: false,
        isOverflowFromReplace: true,
      }),
    ]);

    // 4) Mixed pricing layers (percentage cashback + per-spend-unit miles) at spendAmount = 20,000:
    // base 1% cashback = 200 元 (NT$200) + bonus 20元/哩 capped at 500 哩 (NT$200) -> NT$400 (2%)
    const mixedSpend = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet: { cardIds: ['mixed-pricing-card'] },
      spendAmount: 20000,
    });
    expect(mixedSpend.topCombos[0]).toMatchObject({
      cardId: 'mixed-pricing-card',
      estimatedRewardTwd: 400,
      effectiveReturnRate: 2,
      headlineReturnRate: 3,
      estimatedRewardsByCurrency: [
        {
          currencyId: 'cashback',
          currencyName: '刷卡金',
          currencyUnitLabel: '元',
          units: 200,
          twd: 200,
        },
        {
          currencyId: 'miles',
          currencyName: '航空哩程',
          currencyUnitLabel: '哩',
          units: 500,
          twd: 200,
        },
      ],
    });
    expect(mixedSpend.topCombos[0]!.estimatedRewardUnits).toBeUndefined();

    // 5) Points per-spend-unit rule with valuation override & minSpendTwd threshold:
    // Lowering tree_points to 0.5 halves rate from 4% -> 2%, while spendCeilingTwd stays 10,000
    const loweredPoints = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet: { cardIds: ['points-per-spend-card'] },
      valuations: { tree_points: 0.5 },
    });
    expect(loweredPoints.topCombos[0]).toMatchObject({
      effectiveReturnRate: 2,
      spendCeilingTwd: 10000,
    });

    const unmetPoints = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: milesCatalog,
      wallet: { cardIds: ['points-per-spend-card'] },
      spendAmount: 1000,
    });
    expect(unmetPoints.topCombos[0]).toMatchObject({
      effectiveReturnRate: 0,
      estimatedRewardTwd: 0,
      unmetMinSpendRules: [
        expect.objectContaining({
          ruleId: 'pps-bonus',
          spendPerUnitTwd: 25,
          effectiveRatePercent: 4,
          minSpendTwd: 2000,
          shortfallTwd: 1000,
        }),
      ],
    });
  });
});

describe('Core Domain Seam: Currency valuation persistence and resolution', () => {
  it('loads empty overrides on missing/corrupted storage, sanitizes invalid numbers, round-trips saved overrides, and supports resetting to defaults', () => {
    const emptyStorage = createMemoryStorage();
    expect(loadCurrencyValuations(emptyStorage)).toEqual({});

    const malformedStorage = createMemoryStorage({
      [VALUATIONS_STORAGE_KEY]: '{not valid json',
    });
    expect(loadCurrencyValuations(malformedStorage)).toEqual({});

    const wrongVersionStorage = createMemoryStorage({
      [VALUATIONS_STORAGE_KEY]: JSON.stringify({
        version: 99,
        valuations: { miles: 0.7 },
      }),
    });
    expect(loadCurrencyValuations(wrongVersionStorage)).toEqual({});

    const partialCorruptStorage = createMemoryStorage({
      [VALUATIONS_STORAGE_KEY]: JSON.stringify({
        version: 1,
        valuations: {
          miles: 0.65,
          tree_points: 0,
          negative_bad: -0.5,
          nan_bad: 'abc',
          inf_bad: null,
        },
      }),
    });
    expect(loadCurrencyValuations(partialCorruptStorage)).toEqual({
      miles: 0.65,
      tree_points: 0,
    });

    // Updating and persisting overrides
    let overrides = loadCurrencyValuations(emptyStorage);
    overrides = setCurrencyValuation(overrides, 'miles', 0.6, 0.4);
    overrides = setCurrencyValuation(overrides, 'tree_points', 0.85, 1);
    // Invalid negative value is ignored without mutating existing overrides
    overrides = setCurrencyValuation(overrides, 'cashback', -2, 1);
    expect(overrides).toEqual({ miles: 0.6, tree_points: 0.85 });

    saveCurrencyValuations(emptyStorage, overrides);
    expect(loadCurrencyValuations(emptyStorage)).toEqual({
      miles: 0.6,
      tree_points: 0.85,
    });

    // Setting back to default removes override cleanly
    overrides = setCurrencyValuation(overrides, 'miles', 0.4, 0.4);
    expect(overrides).toEqual({ tree_points: 0.85 });

    // Resetting saves empty overrides
    saveCurrencyValuations(emptyStorage, {});
    expect(loadCurrencyValuations(emptyStorage)).toEqual({});
  });

  it('lists all catalog currencies (including currencies referenced only on card rules) with default values and custom flags', () => {
    const customCatalog: CardCatalog = {
      ...SEED_CARD_CATALOG,
      cards: [
        ...SEED_CARD_CATALOG.cards,
        {
          id: 'extra-currency-card',
          name: '限定點數卡',
          issuer: '測試銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'ec-1',
              label: '限定點數回饋',
              layer: 'base',
              ratePercent: 5,
              currencyId: 'promo_points',
            },
          ],
        },
      ],
    };

    const defaultEntries = listCurrencyValuations(customCatalog, {});
    expect(defaultEntries.map((e) => e.currency.id)).toEqual([
      'cashback',
      'line_points',
      'tree_points',
      'taishin_points',
      'esun_epoint',
      'sinopac_feng_points',
      'costco_dollars',
      'cash_points',
      'openpoint',
      'n_points',
      'p_coins',
      'miles',
      'promo_points',
    ]);
    expect(defaultEntries.find((e) => e.currency.id === 'miles')).toMatchObject({
      twdValue: 0.4,
      defaultTwdValue: 0.4,
      isCustom: false,
    });
    expect(
      defaultEntries.find((e) => e.currency.id === 'promo_points'),
    ).toMatchObject({
      twdValue: 1,
      defaultTwdValue: 1,
      isCustom: false,
    });

    const customized = listCurrencyValuations(customCatalog, {
      miles: 0.7,
      tree_points: 0.5,
    });
    expect(customized.find((e) => e.currency.id === 'miles')).toMatchObject({
      twdValue: 0.7,
      defaultTwdValue: 0.4,
      isCustom: true,
    });
    expect(customized.find((e) => e.currency.id === 'tree_points')).toMatchObject({
      twdValue: 0.5,
      defaultTwdValue: 1,
      isCustom: true,
    });
    expect(customized.find((e) => e.currency.id === 'cashback')).toMatchObject({
      twdValue: 1,
      isCustom: false,
    });

    expect(
      resolveCurrencyValuations(customCatalog, { miles: 0.7, tree_points: 0.5 }),
    ).toEqual({
      cashback: 1,
      line_points: 1,
      tree_points: 0.5,
      taishin_points: 1,
      esun_epoint: 1,
      sinopac_feng_points: 1,
      costco_dollars: 1,
      cash_points: 1,
      openpoint: 1,
      n_points: 1,
      p_coins: 1,
      miles: 0.7,
      promo_points: 1,
    });
  });
});

describe('Core Domain Seam: Switchable Plans, Card Qualifications, Foreign Fees, and Rule Validity', () => {
  it('automatically evaluates all mutually exclusive switchable plans, picks the highest-return plan, and omits plan metadata when only base rule matches', () => {
    const generalScenario: SpendingScenario = {
      id: 'domestic_general',
      label: '國內一般消費',
      category: 'general',
      region: 'domestic',
      channel: 'in_person',
    };

    const planCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'tree_points', name: '小樹點', defaultTwdValue: 1, unitLabel: '點' },
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [domesticDiningScenario, generalScenario],
      cards: [
        {
          id: 'a-switch-card',
          name: '切換方案神卡',
          issuer: '國泰世華',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card', 'apple_pay'],
          switchablePlans: [
            { id: 'plan-dining', name: '樂饗購' },
            { id: 'plan-promo', name: '慶生月' },
            { id: 'plan-travel', name: '趣旅行' },
          ],
          rules: [
            {
              id: 'sw-base',
              label: '一般消費基本回饋',
              layer: 'base',
              ratePercent: 0.3,
              currencyId: 'tree_points',
            },
            {
              id: 'sw-dining-lexiangou',
              label: '樂饗購餐飲',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 2.7,
              currencyId: 'tree_points',
              categories: ['dining'],
              planId: 'plan-dining',
            },
            {
              id: 'sw-dining-promo',
              label: '慶生月餐飲加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 4.7,
              currencyId: 'tree_points',
              categories: ['dining'],
              planId: 'plan-promo',
            },
            {
              id: 'sw-travel-foreign',
              label: '趣旅行海外',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 3.0,
              currencyId: 'tree_points',
              regions: ['foreign'],
              planId: 'plan-travel',
            },
          ],
        },
        {
          id: 'z-no-plan-card',
          name: '免切換固定卡',
          issuer: '玉山銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'np-base',
              label: '固定回饋',
              layer: 'base',
              ratePercent: 5,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const diningResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: planCatalog,
      wallet: { cardIds: ['a-switch-card', 'z-no-plan-card'] },
    });

    expect(diningResult.topCombos).toHaveLength(2);
    expect(diningResult.topCombos[0]).toMatchObject({
      cardId: 'z-no-plan-card',
      effectiveReturnRate: 5,
    });
    expect(diningResult.topCombos[0]?.switchablePlanName).toBeUndefined();
    expect(diningResult.topCombos[1]).toMatchObject({
      cardId: 'a-switch-card',
      effectiveReturnRate: 5,
      switchablePlanId: 'plan-promo',
      switchablePlanName: '慶生月',
    });

    const generalResult = evaluateRewards({
      scenario: generalScenario,
      catalog: planCatalog,
      wallet: { cardIds: ['a-switch-card'] },
    });

    expect(generalResult.topCombos).toHaveLength(1);
    expect(generalResult.topCombos[0]).toMatchObject({
      cardId: 'a-switch-card',
      effectiveReturnRate: 0.3,
    });
    expect(generalResult.topCombos[0]?.switchablePlanId).toBeUndefined();
    expect(generalResult.topCombos[0]?.switchablePlanName).toBeUndefined();
  });

  it('filters reward rules by per-card qualifications using card defaults and wallet overrides, and persists qualification state via StorageAdapter', () => {
    const qualCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'tree_points', name: '小樹點', defaultTwdValue: 1, unitLabel: '點' },
        { id: 'taishin_points', name: '台新 Point', defaultTwdValue: 1, unitLabel: '點' },
      ],
      scenarios: [domesticDiningScenario],
      cards: [
        {
          id: 'tier-card',
          name: '分級權益卡',
          issuer: '國泰世華',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          qualifications: [
            {
              id: 'lv1',
              label: 'Level 1（一般持卡人）',
              group: 'tier',
              groupLabel: '會員等級',
            },
            {
              id: 'lv2',
              label: 'Level 2（數位帳戶）',
              group: 'tier',
              groupLabel: '會員等級',
              defaultSelected: true,
            },
            {
              id: 'lv3',
              label: 'Level 3（財管貴賓）',
              group: 'tier',
              groupLabel: '會員等級',
            },
          ],
          rules: [
            {
              id: 'tier-base',
              label: '一般消費',
              layer: 'base',
              ratePercent: 0.3,
              currencyId: 'tree_points',
            },
            {
              id: 'tier-dining-lv1',
              label: 'Lv1 餐飲',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 2.0,
              currencyId: 'tree_points',
              categories: ['dining'],
              requiredQualificationIds: ['lv1'],
            },
            {
              id: 'tier-dining-lv2',
              label: 'Lv2 餐飲',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 3.0,
              currencyId: 'tree_points',
              categories: ['dining'],
              requiredQualificationIds: ['lv2'],
            },
            {
              id: 'tier-dining-lv3',
              label: 'Lv3 餐飲',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 3.3,
              currencyId: 'tree_points',
              categories: ['dining'],
              requiredQualificationIds: ['lv3'],
            },
          ],
        },
        {
          id: 'task-card',
          name: '任務加碼卡',
          issuer: '台新銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          qualifications: [
            {
              id: 'autopay',
              label: '台新帳戶自動扣繳',
              defaultSelected: true,
            },
            {
              id: 'ebill',
              label: '電子帳單',
              defaultSelected: true,
            },
          ],
          rules: [
            {
              id: 'task-base',
              label: '基本回饋',
              layer: 'base',
              ratePercent: 0.5,
              currencyId: 'taishin_points',
            },
            {
              id: 'task-dining-bonus',
              label: '達成雙任務餐飲加碼',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 2.8,
              currencyId: 'taishin_points',
              categories: ['dining'],
              requiredQualificationIds: ['autopay', 'ebill'],
            },
          ],
        },
      ],
    };

    const defaultResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: qualCatalog,
      wallet: { cardIds: ['tier-card', 'task-card'] },
    });
    expect(defaultResult.topCombos[0]).toMatchObject({
      cardId: 'tier-card',
      effectiveReturnRate: 3,
    });
    expect(defaultResult.topCombos[1]).toMatchObject({
      cardId: 'task-card',
      effectiveReturnRate: 2.8,
    });

    const tierCard = qualCatalog.cards[0]!;
    const taskCard = qualCatalog.cards[1]!;
    const tierLv1 = toggleCardQualification(
      tierCard,
      resolveCardQualifications(tierCard),
      'lv1',
    );
    expect(tierLv1).toEqual(['lv1']);

    const lv1Result = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: qualCatalog,
      wallet: {
        cardIds: ['tier-card', 'task-card'],
        cardQualifications: { 'tier-card': tierLv1 },
      },
    });
    expect(lv1Result.topCombos[0]).toMatchObject({
      cardId: 'task-card',
      effectiveReturnRate: 2.8,
    });
    expect(lv1Result.topCombos[1]).toMatchObject({
      cardId: 'tier-card',
      effectiveReturnRate: 2,
    });

    const taskWithoutAutopay = toggleCardQualification(
      taskCard,
      resolveCardQualifications(taskCard),
      'autopay',
    );
    expect(taskWithoutAutopay).toEqual(['ebill']);

    const storage = createMemoryStorage();
    saveCardQualifications(storage, {
      'tier-card': tierLv1,
      'task-card': taskWithoutAutopay,
    });
    const restored = loadCardQualifications(storage);
    expect(restored).toEqual({
      'tier-card': ['lv1'],
      'task-card': ['ebill'],
    });

    const afterTaskUnchecked = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: qualCatalog,
      wallet: {
        cardIds: ['tier-card', 'task-card'],
        cardQualifications: restored,
      },
    });
    expect(afterTaskUnchecked.topCombos[0]).toMatchObject({
      cardId: 'tier-card',
      effectiveReturnRate: 2,
    });
    expect(afterTaskUnchecked.topCombos[1]).toMatchObject({
      cardId: 'task-card',
      effectiveReturnRate: 0.5,
    });

    const corruptStorage = createMemoryStorage({
      'whichcard:card-qualifications': '{bad json',
    });
    expect(loadCardQualifications(corruptStorage)).toEqual({});
  });

  it('ranks foreign spend by gross effective return rate without deducting 1.5% FTF (ADR-0003), annotates charged vs waived fees, and prefers fee-free on tie', () => {
    const foreignScenario: SpendingScenario = {
      id: 'foreign_jp',
      label: '日本實體消費',
      category: 'general',
      region: 'foreign',
      channel: 'in_person',
    };

    const foreignCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [foreignScenario, domesticDiningScenario],
      cards: [
        {
          id: 'foreign-high-gross',
          name: '高帳面海外實體卡',
          issuer: '台北富邦',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'fhg-foreign',
              label: '海外實體 3.5%',
              layer: 'base',
              ratePercent: 3.5,
              currencyId: 'cashback',
              regions: ['foreign'],
            },
            {
              id: 'fhg-domestic',
              label: '國內餐飲 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
          ],
        },
        {
          id: 'a-foreign-fee-tie',
          name: '收手續費同分卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'aft-foreign',
              label: '海外 3%',
              layer: 'base',
              ratePercent: 3.0,
              currencyId: 'cashback',
              regions: ['foreign'],
            },
          ],
        },
        {
          id: 'z-crossborder-qr',
          name: '跨境掃碼免手續費卡',
          issuer: '玉山銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card', 'pxpay'],
          rules: [
            {
              id: 'cbq-foreign',
              label: '海外全支付 3%',
              layer: 'base',
              ratePercent: 3.0,
              currencyId: 'cashback',
              regions: ['foreign'],
            },
          ],
        },
        {
          id: 'no-ftf-card',
          name: '全免海外手續費卡',
          issuer: '星展銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 0,
          rules: [
            {
              id: 'nftf-foreign',
              label: '海外 2.5%',
              layer: 'base',
              ratePercent: 2.5,
              currencyId: 'cashback',
              regions: ['foreign'],
            },
          ],
        },
      ],
    };

    const foreignResult = evaluateRewards({
      scenario: foreignScenario,
      catalog: foreignCatalog,
      wallet: {
        cardIds: [
          'foreign-high-gross',
          'a-foreign-fee-tie',
          'z-crossborder-qr',
          'no-ftf-card',
        ],
      },
      topN: 4,
    });

    expect(foreignResult.topCombos[0]).toMatchObject({
      cardId: 'foreign-high-gross',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 3.5,
      foreignTransactionFee: { waived: false, ratePercent: 1.5 },
    });

    expect(foreignResult.topCombos[1]).toMatchObject({
      cardId: 'z-crossborder-qr',
      paymentMethod: 'pxpay',
      effectiveReturnRate: 3.0,
      foreignTransactionFee: { waived: true, ratePercent: 0 },
    });
    expect(foreignResult.topCombos[2]).toMatchObject({
      cardId: 'a-foreign-fee-tie',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 3.0,
      foreignTransactionFee: { waived: false, ratePercent: 1.5 },
    });

    expect(foreignResult.topCombos[3]).toMatchObject({
      cardId: 'no-ftf-card',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2.5,
      foreignTransactionFee: { waived: true, ratePercent: 0 },
    });

    const domesticResult = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: foreignCatalog,
      wallet: { cardIds: ['foreign-high-gross'] },
    });
    expect(domesticResult.topCombos[0]?.foreignTransactionFee).toBeUndefined();
  });

  it('checks rule validity against injected Clock on boundary day vs next day, keeping expired rules calculated and ranked with expiration flags', () => {
    const generalScenario: SpendingScenario = {
      id: 'domestic_general',
      label: '國內一般消費',
      category: 'general',
      region: 'domestic',
      channel: 'in_person',
    };

    const validityCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [domesticDiningScenario, generalScenario],
      cards: [
        {
          id: 'card-expiring-bonus',
          name: '半年期加碼卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'eb-base',
              label: '全年一般基本回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
              validity: { validFrom: '2026-01-01', validTo: '2026-12-31' },
            },
            {
              id: 'eb-dining-bonus',
              label: '上半年餐飲加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 3,
              currencyId: 'cashback',
              categories: ['dining'],
              validity: { validFrom: '2026-01-01', validTo: '2026-06-30' },
            },
          ],
        },
        {
          id: 'card-replaced-base',
          name: '取代基礎有效卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'rb-base',
              label: '上半年基本回饋',
              layer: 'base',
              ratePercent: 0.5,
              currencyId: 'cashback',
              validity: { validFrom: '2026-01-01', validTo: '2026-06-30' },
            },
            {
              id: 'rb-dining-replace',
              label: '全年餐飲取代回饋',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 3.2,
              currencyId: 'cashback',
              categories: ['dining'],
              validity: { validFrom: '2026-01-01', validTo: '2026-12-31' },
            },
          ],
        },
      ],
    };

    const wallet: Wallet = {
      cardIds: ['card-expiring-bonus', 'card-replaced-base'],
    };

    const onBoundaryDay = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: validityCatalog,
      wallet,
      clock: createFixedClock('2026-06-30T23:59:59Z'),
    });
    expect(onBoundaryDay.topCombos[0]).toMatchObject({
      cardId: 'card-expiring-bonus',
      effectiveReturnRate: 4,
      hasExpiredRules: false,
      expiredRuleIds: [],
    });
    expect(onBoundaryDay.topCombos[1]).toMatchObject({
      cardId: 'card-replaced-base',
      effectiveReturnRate: 3.2,
      hasExpiredRules: false,
      expiredRuleIds: [],
    });

    const nextDayDining = evaluateRewards({
      scenario: domesticDiningScenario,
      catalog: validityCatalog,
      wallet,
      clock: createFixedClock('2026-07-01T00:00:00Z'),
    });
    expect(nextDayDining.topCombos[0]).toMatchObject({
      cardId: 'card-expiring-bonus',
      effectiveReturnRate: 4,
      hasExpiredRules: true,
      expiredRuleIds: ['eb-dining-bonus'],
    });
    expect(nextDayDining.topCombos[1]).toMatchObject({
      cardId: 'card-replaced-base',
      effectiveReturnRate: 3.2,
      hasExpiredRules: false,
      expiredRuleIds: [],
    });

    const nextDayGeneral = evaluateRewards({
      scenario: generalScenario,
      catalog: validityCatalog,
      wallet,
      clock: createFixedClock('2026-07-01T00:00:00Z'),
    });
    expect(nextDayGeneral.topCombos[0]).toMatchObject({
      cardId: 'card-expiring-bonus',
      effectiveReturnRate: 1,
      hasExpiredRules: false,
      expiredRuleIds: [],
    });
    expect(nextDayGeneral.topCombos[1]).toMatchObject({
      cardId: 'card-replaced-base',
      effectiveReturnRate: 0.5,
      hasExpiredRules: true,
      expiredRuleIds: ['rb-base'],
    });
  });
});

describe('Core Domain Seam: custom cards and rule overrides (ADR-0005)', () => {
  it('persists custom cards separately, supports upsert/delete, and merges them into the effective catalog with isCustom status', () => {
    const storage = createMemoryStorage();
    expect(CUSTOM_CARDS_STORAGE_KEY).toBe('whichcard:custom-cards');
    expect(loadCustomCards(storage)).toEqual([]);

    const customCard: CardDefinition = {
      id: 'custom-local-card',
      name: '地方銀行簽帳卡',
      issuer: '地方銀行',
      verifiedAt: '2026-06-15',
      supportedPaymentMethods: ['physical_card', 'line_pay'],
      rules: [
        {
          id: 'custom-base',
          label: '國內一般回饋',
          layer: 'base',
          ratePercent: 2.2,
          currencyId: 'cashback',
          regions: ['domestic'],
        },
      ],
    };

    const added = upsertCustomCard([], customCard);
    saveCustomCards(storage, added);
    expect(storage.getItem(CUSTOM_CARDS_STORAGE_KEY)).not.toBeNull();
    expect(loadCustomCards(storage)).toEqual([customCard]);

    const updated = upsertCustomCard(added, {
      ...customCard,
      name: '地方銀行御璽卡',
    });
    expect(updated).toHaveLength(1);
    expect(updated[0]?.name).toBe('地方銀行御璽卡');

    const effective = resolveEffectiveCatalog(sampleCatalog, updated, {});
    expect(effective.catalog.cards).toHaveLength(sampleCatalog.cards.length + 1);
    expect(effective.cardStatuses['custom-local-card']).toMatchObject({
      isCustom: true,
      isOverridden: false,
      hasNewerBuiltInVersion: false,
    });
    expect(effective.cardStatuses['card-a']).toMatchObject({
      isCustom: false,
      isOverridden: false,
      hasNewerBuiltInVersion: false,
    });

    const removed = deleteCustomCard(updated, 'custom-local-card');
    saveCustomCards(storage, removed);
    expect(loadCustomCards(storage)).toEqual([]);
  });

  it('persists rule overrides separately, detects newer built-in versions via per-card version or catalog fallback, and resets to latest built-in rule', () => {
    const storage = createMemoryStorage();
    const clock = createFixedClock('2026-06-15T00:00:00Z');
    expect(RULE_OVERRIDES_STORAGE_KEY).toBe('whichcard:rule-overrides');
    expect(loadRuleOverrides(storage)).toEqual({});

    const builtInCardA = sampleCatalog.cards[0]!;
    const builtInCardB = sampleCatalog.cards[1]!;
    const cardWithoutExplicitVersion: CardDefinition = {
      id: 'card-no-version',
      name: '無卡版號卡',
      issuer: '銀行 Z',
      verifiedAt: '2026-01-01',
      supportedPaymentMethods: ['physical_card'],
      rules: [
        {
          id: 'z-base',
          label: '基本 1%',
          layer: 'base',
          ratePercent: 1,
          currencyId: 'cashback',
        },
      ],
    };

    const v1Catalog: CardCatalog = {
      ...sampleCatalog,
      version: 1,
      cards: [...sampleCatalog.cards, cardWithoutExplicitVersion],
    };

    let overrides = upsertRuleOverride(
      {},
      builtInCardA,
      v1Catalog.version,
      {
        ...builtInCardA,
        rules: [
          {
            id: 'a-override-base',
            label: '個人覆寫 5%',
            layer: 'base',
            ratePercent: 5,
            currencyId: 'cashback',
          },
        ],
      },
      clock,
    );
    overrides = upsertRuleOverride(
      overrides,
      builtInCardB,
      v1Catalog.version,
      {
        ...builtInCardB,
        name: '卡片 B（微調）',
      },
      clock,
    );
    overrides = upsertRuleOverride(
      overrides,
      cardWithoutExplicitVersion,
      v1Catalog.version,
      {
        ...cardWithoutExplicitVersion,
        rules: [
          {
            id: 'z-override',
            label: '個人覆寫 4%',
            layer: 'base',
            ratePercent: 4,
            currencyId: 'cashback',
          },
        ],
      },
      clock,
    );

    saveRuleOverrides(storage, overrides);
    const reloaded = loadRuleOverrides(storage);
    expect(reloaded['card-a']).toMatchObject({
      cardId: 'card-a',
      baseCatalogVersion: 1,
      baseCardVersion: 1,
      updatedAt: '2026-06-15',
    });

    // Same catalog version -> overridden, not newer
    const v1Effective = resolveEffectiveCatalog(v1Catalog, [], reloaded);
    expect(v1Effective.cardStatuses['card-a']).toMatchObject({
      isOverridden: true,
      hasNewerBuiltInVersion: false,
      isCustom: false,
    });
    expect(
      v1Effective.catalog.cards.find((c) => c.id === 'card-a')?.rules[0]
        ?.ratePercent,
    ).toBe(5);

    // Catalog v2: card-a bumped to v2, card-b stays explicit v1, card-no-version inherits catalog v2
    const v2Catalog: CardCatalog = {
      ...v1Catalog,
      version: 2,
      updatedAt: '2026-07-01',
      cards: v1Catalog.cards.map((card) => {
        if (card.id === 'card-a') {
          return {
            ...card,
            version: 2,
            rules: [
              {
                id: 'a-v2-base',
                label: '新版內建 3%',
                layer: 'base',
                ratePercent: 3,
                currencyId: 'cashback',
              },
            ],
          };
        }
        return card;
      }),
    };

    const v2Effective = resolveEffectiveCatalog(v2Catalog, [], reloaded);
    // Preserves user override for card-a and flags newer built-in version
    expect(v2Effective.cardStatuses['card-a']).toMatchObject({
      isOverridden: true,
      hasNewerBuiltInVersion: true,
      builtInVersion: 2,
      baseCardVersion: 1,
      baseCatalogVersion: 1,
    });
    expect(
      v2Effective.catalog.cards.find((c) => c.id === 'card-a')?.rules[0]
        ?.ratePercent,
    ).toBe(5);
    // Untouched card-b with explicit version 1 is NOT falsely flagged
    expect(v2Effective.cardStatuses['card-b']).toMatchObject({
      isOverridden: true,
      hasNewerBuiltInVersion: false,
      builtInVersion: 1,
    });
    // Card without explicit version falls back to catalog.version (2 > 1)
    expect(v2Effective.cardStatuses['card-no-version']).toMatchObject({
      isOverridden: true,
      hasNewerBuiltInVersion: true,
      builtInVersion: 2,
      baseCardVersion: 1,
    });

    // 1-click reset clears override and immediately exposes latest v2 built-in rule
    const afterReset = resetRuleOverride(reloaded, 'card-a');
    saveRuleOverrides(storage, afterReset);
    const resetEffective = resolveEffectiveCatalog(
      v2Catalog,
      [],
      loadRuleOverrides(storage),
    );
    expect(resetEffective.cardStatuses['card-a']).toMatchObject({
      isOverridden: false,
      hasNewerBuiltInVersion: false,
    });
    expect(
      resetEffective.catalog.cards.find((c) => c.id === 'card-a')?.rules[0]
        ?.ratePercent,
    ).toBe(3);
  });

  it('validates card definitions against missing names, negative rates/caps/thresholds/fees, empty rule labels, and inverted validity dates', () => {
    const validCard: CardDefinition = {
      id: 'custom-valid',
      name: '我的神卡',
      issuer: '某銀行',
      verifiedAt: '2026-06-15',
      supportedPaymentMethods: ['physical_card'],
      foreignTransactionFeePercent: 1.5,
      rules: [
        {
          id: 'r1',
          label: '國內基本回饋',
          layer: 'base',
          ratePercent: 1,
          currencyId: 'cashback',
          rewardCap: { amount: 300, period: 'monthly' },
          minSpendTwd: 500,
          validity: { validFrom: '2026-01-01', validTo: '2026-12-31' },
        },
      ],
    };
    expect(validateCardDefinition(validCard)).toEqual({
      valid: true,
      errors: [],
    });

    const invalidCard: CardDefinition = {
      ...validCard,
      name: '   ',
      foreignTransactionFeePercent: -0.5,
      rules: [
        {
          id: 'r-bad',
          label: '   ',
          layer: 'bonus',
          ratePercent: -2,
          currencyId: 'cashback',
          rewardCap: { amount: -100, period: 'monthly' },
          minSpendTwd: -50,
          validity: { validFrom: '2026-12-31', validTo: '2026-01-01' },
        },
      ],
    };
    const invalidResult = validateCardDefinition(invalidCard);
    expect(invalidResult.valid).toBe(false);
    expect(invalidResult.errors.length).toBeGreaterThanOrEqual(5);
    expect(invalidResult.errors.some((e) => e.includes('卡名'))).toBe(true);
    expect(invalidResult.errors.some((e) => e.includes('回饋率'))).toBe(true);
    expect(invalidResult.errors.some((e) => e.includes('回饋上限'))).toBe(true);
    expect(invalidResult.errors.some((e) => e.includes('效期'))).toBe(true);
  });
});

describe('JSON backup export, validation, and restore', () => {
  it('round-trips full user state (wallet, qualifications, rule overrides, custom cards, valuations) with version and exportedAt from Clock', () => {
    const sourceStorage = createMemoryStorage();
    const clock = createFixedClock('2026-07-04T08:30:00.000Z');

    saveWalletState(sourceStorage, {
      wallet: { cardIds: ['card-a', 'custom-1'] },
      isInitialized: true,
    });
    saveCardQualifications(sourceStorage, {
      'card-a': ['qual-vip', 'qual-autopay'],
    });
    const overrideMap = upsertRuleOverride(
      {},
      sampleCatalog.cards[0]!,
      sampleCatalog.version,
      {
        ...sampleCatalog.cards[0]!,
        rules: [
          {
            id: 'a-base-override',
            label: '國內基本回饋',
            layer: 'base',
            ratePercent: 2.5,
            currencyId: 'cashback',
            regions: ['domestic'],
          },
        ],
      },
      clock,
    );
    saveRuleOverrides(sourceStorage, overrideMap);

    const customCard: CardDefinition = {
      id: 'custom-1',
      name: '自訂神卡',
      issuer: '測試銀行',
      verifiedAt: '2026-07-04',
      supportedPaymentMethods: ['physical_card', 'line_pay'],
      foreignTransactionFeePercent: 1.5,
      rules: [
        {
          id: 'c1-base',
          label: '國內一般',
          layer: 'base',
          ratePercent: 3,
          currencyId: 'cashback',
          regions: ['domestic'],
        },
      ],
    };
    saveCustomCards(sourceStorage, [customCard]);
    saveCurrencyValuations(sourceStorage, {
      miles: 0.6,
      line_points: 1.1,
    });

    const payload = createBackupPayload(sourceStorage, clock);
    expect(payload.version).toBe(BACKUP_FORMAT_VERSION);
    expect(payload.exportedAt).toBe('2026-07-04T08:30:00.000Z');

    const json = serializeBackup(payload);
    const parsed = parseAndValidateBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.summary).toEqual({
      version: 1,
      exportedAt: '2026-07-04T08:30:00.000Z',
      ownedCardCount: 2,
      qualificationCardCount: 1,
      customCardCount: 1,
      ruleOverrideCount: 1,
      valuationOverrideCount: 2,
      pinnedScenarioCount: 0,
      searchHistoryCount: 0,
    });

    // Restore into a completely fresh empty storage
    const targetStorage = createMemoryStorage();
    const applied = applyBackup(targetStorage, parsed.backup);

    expect(applied.walletState).toEqual({
      wallet: { cardIds: ['card-a', 'custom-1'] },
      isInitialized: true,
    });
    expect(applied.cardQualifications).toEqual({
      'card-a': ['qual-vip', 'qual-autopay'],
    });
    expect(applied.ruleOverrides).toEqual(overrideMap);
    expect(applied.customCards).toEqual([customCard]);
    expect(applied.valuations).toEqual({
      miles: 0.6,
      line_points: 1.1,
    });

    // Confirm all 5 standalone storage keys match
    expect(loadWalletState(targetStorage)).toEqual(applied.walletState);
    expect(loadCardQualifications(targetStorage)).toEqual(
      applied.cardQualifications,
    );
    expect(loadRuleOverrides(targetStorage)).toEqual(applied.ruleOverrides);
    expect(loadCustomCards(targetStorage)).toEqual(applied.customCards);
    expect(loadCurrencyValuations(targetStorage)).toEqual(applied.valuations);

    expect(targetStorage.getItem(WALLET_STORAGE_KEY)).not.toBeNull();
    expect(targetStorage.getItem(CARD_QUALIFICATIONS_STORAGE_KEY)).not.toBeNull();
    expect(targetStorage.getItem(RULE_OVERRIDES_STORAGE_KEY)).not.toBeNull();
    expect(targetStorage.getItem(CUSTOM_CARDS_STORAGE_KEY)).not.toBeNull();
    expect(targetStorage.getItem(VALUATIONS_STORAGE_KEY)).not.toBeNull();
  });

  it('safely rejects malformed JSON, missing fields, unsupported versions, negative valuations, and invalid custom cards/overrides with Traditional Chinese errors', () => {
    const validBase = {
      version: 1,
      exportedAt: '2026-07-04T08:30:00.000Z',
      wallet: { cardIds: ['card-a'], initialized: true },
      cardQualifications: { 'card-a': ['qual-1'] },
      ruleOverrides: {},
      customCards: [],
      valuations: { miles: 0.5 },
    };

    const assertRejected = (raw: string, expectedHint: string) => {
      const result = parseAndValidateBackup(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain(expectedHint);
      }
    };

    assertRejected('', 'JSON');
    assertRejected('{not valid json', 'JSON');
    assertRejected('[]', '物件');
    assertRejected('null', '物件');

    assertRejected(JSON.stringify({ ...validBase, version: 2 }), '版本');
    assertRejected(JSON.stringify({ ...validBase, version: '1' }), '版本');
    assertRejected(
      JSON.stringify({ ...validBase, exportedAt: 'not-a-date' }),
      '匯出時間',
    );
    assertRejected(
      JSON.stringify({ ...validBase, wallet: { cardIds: 'bad', initialized: true } }),
      '卡包',
    );
    assertRejected(
      JSON.stringify({ ...validBase, wallet: { cardIds: ['card-a'], initialized: 'yes' } }),
      '卡包',
    );
    assertRejected(
      JSON.stringify({ ...validBase, wallet: { cardIds: [''], initialized: true } }),
      '卡包',
    );
    assertRejected(
      JSON.stringify({ ...validBase, cardQualifications: { 'card-a': [123] } }),
      '卡片資格',
    );
    assertRejected(
      JSON.stringify({ ...validBase, valuations: { miles: -0.2 } }),
      '點數估值',
    );
    assertRejected(
      JSON.stringify({ ...validBase, valuations: { miles: '0.5' } }),
      '點數估值',
    );
    assertRejected(
      JSON.stringify({
        ...validBase,
        customCards: [
          {
            id: 'bad-card',
            name: '   ',
            issuer: '銀行',
            verifiedAt: '2026-07-04',
            supportedPaymentMethods: ['physical_card'],
            rules: [],
          },
        ],
      }),
      '卡名',
    );
    assertRejected(
      JSON.stringify({
        ...validBase,
        customCards: [
          {
            id: 'bad-rule-card',
            name: '異常卡',
            issuer: '銀行',
            verifiedAt: '2026-07-04',
            supportedPaymentMethods: ['physical_card'],
            rules: [
              {
                id: 'r1',
                label: '負回饋',
                layer: 'base',
                ratePercent: -1,
                currencyId: 'cashback',
              },
            ],
          },
        ],
      }),
      '回饋率',
    );
    assertRejected(
      JSON.stringify({
        ...validBase,
        ruleOverrides: {
          'card-a': {
            cardId: 'card-b',
            baseCatalogVersion: 1,
            baseCardVersion: 1,
            updatedAt: '2026-07-04',
            card: sampleCatalog.cards[0],
          },
        },
      }),
      '規則覆寫',
    );
    assertRejected(
      JSON.stringify({
        ...validBase,
        ruleOverrides: {
          'card-a': {
            cardId: 'card-a',
            baseCatalogVersion: 1,
            baseCardVersion: 1,
            updatedAt: '2026-07-04',
            card: {
              ...sampleCatalog.cards[0],
              rules: [
                {
                  id: 'r-bad',
                  label: '負回饋',
                  layer: 'base',
                  ratePercent: -3,
                  currencyId: 'cashback',
                },
              ],
            },
          },
        },
      }),
      '回饋率',
    );

    const { wallet: _omitWallet, ...missingWallet } = validBase;
    assertRejected(JSON.stringify(missingWallet), '卡包');

    // Deduplicates duplicate cardIds cleanly
    const deduped = parseAndValidateBackup(
      JSON.stringify({
        ...validBase,
        wallet: { cardIds: ['card-a', 'card-a', 'card-b'], initialized: true },
      }),
    );
    expect(deduped.ok).toBe(true);
    if (deduped.ok) {
      expect(deduped.backup.wallet.cardIds).toEqual(['card-a', 'card-b']);
      expect(deduped.summary.ownedCardCount).toBe(2);
    }
  });
});

describe('Core Domain Seam: Taiwan Flagship Catalog & Checkout Regressions (#11)', () => {
  it('ships 33 valid curated flagship Taiwan credit cards with version, verifiedAt, and rule validity metadata', () => {
    expect(SEED_CARD_CATALOG.cards).toHaveLength(33);

    const cardIds = SEED_CARD_CATALOG.cards.map((c) => c.id);
    expect(cardIds).toEqual(
      expect.arrayContaining([
        'cathay-cube',
        'taishin-richart',
        'esun-unicard',
        'esun-ubear',
        'sinopac-dawho',
        'sinopac-multi-currency',
        'sinopac-sport',
        'fubon-j',
        'fubon-costco',
        'ubot-jihe',
        'ubot-linepoint',
        'dbs-eco',
        'ctbc-linepay',
        'hsbc-liveplus-diamond',
        'hsbc-travel-signature',
        'ctbc-uniopen',
        'kgi-mbuy',
        'mega-esec',
        'mega-lido',
        'mega-bt21',
        'ubot-linebank',
        'scb-linebank',
        'nextbank-debit',
        'firstbank-ileo',
        'chb-mybuy',
        'rakuten-pandaj',
        'esun-pi',
        'feib-lejia',
        'dbs-aov',
        'hsbc-travel-infinite',
        'esun-starlux-world',
        'cathay-eva-infinite',
        'ctbc-ci-infinite',
      ]),
    );

    for (const card of SEED_CARD_CATALOG.cards) {
      expect(validateCardDefinition(card)).toEqual({
        valid: true,
        errors: [],
      });
      expect(card.version).toBeGreaterThanOrEqual(2);
      expect(card.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(
        card.rules.some(
          (rule) => Boolean(rule.validity?.validFrom) && Boolean(rule.validity?.validTo),
        ),
      ).toBe(true);
    }

    expect(SAMPLE_WALLET.cardIds).toEqual([
      'cathay-cube',
      'esun-ubear',
      'sinopac-sport',
      'dbs-eco',
      'hsbc-travel-signature',
    ]);
  });

  it('ships all 16 curated Taiwan merchants with accurate category inheritance, aliases, exclusions, and acceptance', () => {
    const merchantIds = (SEED_CARD_CATALOG.merchants ?? []).map((m) => m.id);
    expect(merchantIds).toEqual(
      expect.arrayContaining([
        'px-mart',
        'seven-eleven',
        'family-mart',
        'costco',
        'starbucks',
        'mcdonalds',
        'shopee',
        'momo',
        'pchome',
        'uber-eats',
        'foodpanda',
        'netflix',
        'japan-in-store',
        'thsr',
        'cpc',
        'utilities',
      ]),
    );

    expect(searchScenarios('全聯', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('px-mart');
    expect(searchScenarios('小七', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('seven-eleven');
    expect(searchScenarios('全家', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('family-mart');
    expect(searchScenarios('costco', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('costco');
    expect(searchScenarios('sbux', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('starbucks');
    expect(searchScenarios('麥當勞', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('mcdonalds');
    expect(searchScenarios('網飛', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('netflix');
    expect(searchScenarios('jp', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('japan-in-store');
    expect(searchScenarios('高鐵', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('thsr');
    expect(searchScenarios('中油', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('cpc');
    expect(searchScenarios('水電', SEED_CARD_CATALOG).matches[0]?.merchant?.id).toBe('utilities');
  });

  it('passes real-world Taiwan checkout regressions across exclusions, mobile pay, switchable plans, cap reranking, foreign fees, and miles valuation', () => {
    const clock = createFixedClock('2026-12-20T12:00:00Z');

    // 1. 全聯福利中心：排除 LINE Pay / 街口支付，CUBE 集精選 2% 與 Unicard 全支付 3% 有效
    const pxScenario = searchScenarios('全聯', SEED_CARD_CATALOG).matches[0]!.scenario;
    const pxLinePay = evaluateRewards({
      scenario: pxScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      paymentMethodFilter: 'line_pay',
      clock,
    });
    expect(pxLinePay.topCombos).toEqual([]);

    const pxJk = evaluateRewards({
      scenario: pxScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      paymentMethodFilter: 'jkopay',
      clock,
    });
    expect(pxJk.topCombos).toEqual([]);

    const pxSample = evaluateRewards({
      scenario: pxScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      clock,
    });
    expect(pxSample.topCombos[0]).toMatchObject({
      cardId: 'cathay-cube',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
      requiresSwitchablePlan: true,
      switchablePlanName: '集精選',
    });
    expect(pxSample.topCombos[1]?.effectiveReturnRate).toBe(0);
    expect(pxSample.topCombos[1]?.generalSpendExcluded).toBe(true);

    const pxWithUnicard = evaluateRewards({
      scenario: pxScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: { cardIds: ['cathay-cube', 'esun-unicard'] },
      clock,
    });
    expect(pxWithUnicard.topCombos[0]).toMatchObject({
      cardId: 'esun-unicard',
      paymentMethod: 'pxpay',
      effectiveReturnRate: 3,
      requiresSwitchablePlan: true,
      switchablePlanName: '簡單選',
    });

    // 2. 7-ELEVEN：行動支付（U Bear LINE Pay 3%）勝過實體卡（CUBE 集精選 2%）
    const sevenScenario = searchScenarios('7-11', SEED_CARD_CATALOG).matches[0]!.scenario;
    const sevenResult = evaluateRewards({
      scenario: sevenScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      clock,
    });
    expect(sevenResult.topCombos[0]).toMatchObject({
      cardId: 'esun-ubear',
      paymentMethod: 'line_pay',
      effectiveReturnRate: 3,
    });
    expect(sevenResult.topCombos[1]).toMatchObject({
      cardId: 'cathay-cube',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2,
      requiresSwitchablePlan: true,
      switchablePlanName: '集精選',
    });

    // 3. 切換方案提示：CUBE / 台新 Richart / 玉山 Unicard
    const diningScenario = SEED_CARD_CATALOG.scenarios.find((s) => s.id === 'domestic_dining')!;
    const planCardsResult = evaluateRewards({
      scenario: diningScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: { cardIds: ['cathay-cube', 'taishin-richart', 'esun-unicard'] },
      clock,
    });
    expect(planCardsResult.topCombos.find((c) => c.cardId === 'taishin-richart')).toMatchObject({
      requiresSwitchablePlan: true,
      switchablePlanName: 'Pay 著刷',
      effectiveReturnRate: 3.8,
    });
    expect(planCardsResult.topCombos.find((c) => c.cardId === 'cathay-cube')).toMatchObject({
      requiresSwitchablePlan: true,
      switchablePlanName: '樂饗購',
      effectiveReturnRate: 3,
    });
    expect(planCardsResult.topCombos.find((c) => c.cardId === 'esun-unicard')).toMatchObject({
      requiresSwitchablePlan: true,
      switchablePlanName: '簡單選',
      effectiveReturnRate: 3,
    });

    // 4. 大額買筆電（NT$50,000）觸發低封頂高趴卡截斷重排
    const onlineScenario = SEED_CARD_CATALOG.scenarios.find((s) => s.id === 'online_shopping')!;
    const smallOnline = evaluateRewards({
      scenario: onlineScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      clock,
    });
    expect(smallOnline.topCombos[0]).toMatchObject({
      cardId: 'sinopac-sport',
      effectiveReturnRate: 5,
    });

    const laptop50k = evaluateRewards({
      scenario: onlineScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      spendAmount: 50000,
      clock,
    });
    expect(laptop50k.topCombos.map((c) => c.cardId)).toEqual([
      'cathay-cube',
      'hsbc-travel-signature',
      'sinopac-sport',
    ]);
    expect(laptop50k.topCombos[0]?.estimatedRewardTwd).toBe(1500);
    expect(laptop50k.topCombos[1]?.estimatedRewardTwd).toBeCloseTo(1111.11, 2);
    expect(laptop50k.topCombos[2]?.estimatedRewardTwd).toBe(850);

    // 5. 日本實體原始回饋排序＋1.5% 國外交易手續費提示（對比免手續費跨境掃碼）
    const jpScenario = searchScenarios('japan', SEED_CARD_CATALOG).matches[0]!.scenario;
    const jpWithQr = evaluateRewards({
      scenario: jpScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: { cardIds: ['dbs-eco', 'esun-unicard', 'esun-ubear'] },
      clock,
    });
    expect(jpWithQr.topCombos[0]).toMatchObject({
      cardId: 'dbs-eco',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 5,
      foreignTransactionFee: { waived: false, ratePercent: 1.5 },
    });
    expect(jpWithQr.topCombos[1]).toMatchObject({
      cardId: 'esun-unicard',
      paymentMethod: 'pxpay',
      effectiveReturnRate: 3,
      foreignTransactionFee: { waived: true, ratePercent: 0 },
    });
    expect(jpWithQr.topCombos[2]).toMatchObject({
      cardId: 'esun-ubear',
      paymentMethod: 'jkopay',
      effectiveReturnRate: 3,
      foreignTransactionFee: { waived: true, ratePercent: 0 },
    });

    // 6. 哩程卡估值調整影響排名
    const jpDefaultMiles = evaluateRewards({
      scenario: jpScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      clock,
    });
    expect(jpDefaultMiles.topCombos[0]?.cardId).toBe('dbs-eco');
    expect(
      jpDefaultMiles.topCombos.find((c) => c.cardId === 'hsbc-travel-signature'),
    ).toBeUndefined();

    const jpHighMiles = evaluateRewards({
      scenario: jpScenario,
      catalog: SEED_CARD_CATALOG,
      wallet: SAMPLE_WALLET,
      valuations: { miles: 0.8 },
      clock,
    });
    expect(jpHighMiles.topCombos[0]).toMatchObject({
      cardId: 'hsbc-travel-signature',
      effectiveReturnRate: 5.3333,
    });
  });

  it('uses Glossary-aligned CAP_PERIOD_LABELS and avoids 特店 in seedCatalog', () => {
    expect(CAP_PERIOD_LABELS).toEqual({
      per_transaction: '單筆',
      monthly: '每月',
      quarterly: '每季',
      yearly: '每年',
      campaign: '指定效期',
    });

    const serializedSeed = JSON.stringify(SEED_CARD_CATALOG);
    expect(serializedSeed).not.toContain('特店');
    expect(serializedSeed).not.toContain('活動期');
  });

  it('exports shared resolvePricingMode, deduplicateCardIds, and toIsoDate helpers', () => {
    expect(
      resolvePricingMode({
        id: 'm1',
        label: '每 18 元 1 哩',
        layer: 'base',
        spendPerUnitTwd: 18,
        currencyId: 'miles',
      }),
    ).toBe('per_spend_unit');
    expect(
      resolvePricingMode({
        id: 'p1',
        label: '一般 2%',
        layer: 'base',
        ratePercent: 2,
        currencyId: 'cashback',
      }),
    ).toBe('percentage');

    expect(deduplicateCardIds(['a', 'b', 'a', '', 123, 'c', 'b'])).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(toIsoDate(createFixedClock('2026-08-15T23:59:59Z'))).toBe('2026-08-15');
    expect(toIsoDate(new Date('invalid'))).toBe('');
  });

  it('models sinopac-dawho accurately across all three tiers (大大 / 大戶 / 大戶 Plus) on general spend', () => {
    const clock = createFixedClock('2026-12-21T12:00:00Z');
    const domesticGeneral = SEED_CARD_CATALOG.scenarios.find(
      (s) => s.id === 'domestic_general',
    )!;
    const foreignGeneral = SEED_CARD_CATALOG.scenarios.find(
      (s) => s.id === 'foreign_in_person',
    )!;

    // 1. 大大 (default): domestic 1%, foreign 2%, unlimited
    const dadaDom = evaluateRewards({
      scenario: domesticGeneral,
      catalog: SEED_CARD_CATALOG,
      wallet: { cardIds: ['sinopac-dawho'] },
      clock,
    });
    expect(dadaDom.topCombos[0]).toMatchObject({
      cardId: 'sinopac-dawho',
      effectiveReturnRate: 1,
      spendCeilingTwd: null,
    });
    const dadaFx = evaluateRewards({
      scenario: foreignGeneral,
      catalog: SEED_CARD_CATALOG,
      wallet: { cardIds: ['sinopac-dawho'] },
      clock,
    });
    expect(dadaFx.topCombos[0]?.effectiveReturnRate).toBe(2);

    // 2. 大戶: domestic 3.5% (1% + 2.5%), foreign 4.5% (2% + 2.5%), cap 400 -> ceiling 16,000
    const tierDom = evaluateRewards({
      scenario: domesticGeneral,
      catalog: SEED_CARD_CATALOG,
      wallet: {
        cardIds: ['sinopac-dawho'],
        cardQualifications: { 'sinopac-dawho': ['dawho-tier'] },
      },
      spendAmount: 20000,
      clock,
    });
    expect(tierDom.topCombos[0]).toMatchObject({
      cardId: 'sinopac-dawho',
      headlineReturnRate: 3.5,
      spendCeilingTwd: 16000,
      estimatedRewardTwd: 600,
    });
    const tierFx = evaluateRewards({
      scenario: foreignGeneral,
      catalog: SEED_CARD_CATALOG,
      wallet: {
        cardIds: ['sinopac-dawho'],
        cardQualifications: { 'sinopac-dawho': ['dawho-tier'] },
      },
      clock,
    });
    expect(tierFx.topCombos[0]?.effectiveReturnRate).toBe(4.5);

    // 3. 大戶 Plus: domestic 5% (1% + 4%), foreign 6% (2% + 4%), cap 1,000 -> ceiling 25,000
    const plusDom = evaluateRewards({
      scenario: domesticGeneral,
      catalog: SEED_CARD_CATALOG,
      wallet: {
        cardIds: ['sinopac-dawho'],
        cardQualifications: { 'sinopac-dawho': ['dawho-plus'] },
      },
      spendAmount: 30000,
      clock,
    });
    expect(plusDom.topCombos[0]).toMatchObject({
      cardId: 'sinopac-dawho',
      headlineReturnRate: 5,
      spendCeilingTwd: 25000,
      estimatedRewardTwd: 1300,
    });
    const plusFx = evaluateRewards({
      scenario: foreignGeneral,
      catalog: SEED_CARD_CATALOG,
      wallet: {
        cardIds: ['sinopac-dawho'],
        cardQualifications: { 'sinopac-dawho': ['dawho-plus'] },
      },
      clock,
    });
    expect(plusFx.topCombos[0]?.effectiveReturnRate).toBe(6);
  });

  it('persists pinned scenarios and deduplicated search history (max 10) and round-trips through backup', () => {
    const storage = createMemoryStorage();
    const clock = createFixedClock('2026-12-21T12:00:00Z');
    const sc0 = SEED_CARD_CATALOG.scenarios[0]!;
    const sc1 = SEED_CARD_CATALOG.scenarios[1]!;

    let pinned = togglePinnedScenario([], sc0, clock);
    pinned = togglePinnedScenario(pinned, sc1, clock);
    expect(pinned.map((p) => p.scenarioId)).toEqual([sc1.id, sc0.id]);
    pinned = togglePinnedScenario(pinned, sc0, clock);
    expect(pinned.map((p) => p.scenarioId)).toEqual([sc1.id]);
    savePinnedScenarios(storage, pinned);
    expect(loadPinnedScenarios(storage)).toEqual(pinned);

    let history = recordSearchHistory([], sc0, clock);
    history = recordSearchHistory(history, sc1, clock);
    history = recordSearchHistory(history, sc0, clock);
    expect(history.map((h) => h.scenarioId)).toEqual([sc0.id, sc1.id]);

    for (let i = 0; i < 12; i += 1) {
      history = recordSearchHistory(
        history,
        {
          id: `dyn-${i}`,
          label: `場景 ${i}`,
          category: 'general',
          region: 'domestic',
          channel: 'in_person',
        },
        clock,
      );
    }
    expect(history).toHaveLength(10);
    expect(history[0]?.scenarioId).toBe('dyn-11');
    saveSearchHistory(storage, history);
    expect(loadSearchHistory(storage)).toEqual(history);

    const backup = createBackupPayload(storage, clock);
    const parsed = parseAndValidateBackup(serializeBackup(backup));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.summary.pinnedScenarioCount).toBe(1);
      expect(parsed.summary.searchHistoryCount).toBe(10);
      const fresh = createMemoryStorage();
      applyBackup(fresh, parsed.backup);
      expect(loadPinnedScenarios(fresh)).toEqual(pinned);
      expect(loadSearchHistory(fresh)).toEqual(history);
    }
  });
});

