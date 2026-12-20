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
