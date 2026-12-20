import { describe, expect, it } from 'vitest';
import { SAMPLE_WALLET, SEED_CARD_CATALOG } from '../data';
import {
  createFixedClock,
  createMemoryStorage,
  evaluateRewards,
  loadCardQualifications,
  loadWalletState,
  resolveCardQualifications,
  resolveSampleWallet,
  saveCardQualifications,
  saveWalletState,
  searchCardCatalog,
  summarizeCardRuleValidity,
  toggleCardInWallet,
  toggleCardQualification,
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

    // On dining: '慶生月' (0.3 + 4.7 = 5.0%) beats '樂饗購' (0.3 + 2.7 = 3.0%),
    // and never stacks both mutually exclusive plans (would be 7.7% if buggy).
    // Tied at 5.0% with z-no-plan-card -> z-no-plan-card wins tie-break despite later alphabetical id!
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

    // On general spend: no switchable plan rule matches, so only base 0.3% applies
    // and switchablePlanId/Name must NOT be set.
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

    // With default qualifications: tier-card uses lv2 (3.0%) > task-card uses autopay+ebill (2.8%)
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

    // Switching tier-card from lv2 to lv1 drops it to 2.0%, so task-card (2.8%) takes #1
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

    // Unchecking one required boolean task disables the multi-qualification bonus rule (falls back to 0.5%)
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

    // Corrupt storage falls back cleanly to empty record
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

    // ADR-0003: 3.5% gross (with 1.5% FTF) stays #1 ahead of 3.0% fee-waived pxpay!
    expect(foreignResult.topCombos[0]).toMatchObject({
      cardId: 'foreign-high-gross',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 3.5,
      foreignTransactionFee: { waived: false, ratePercent: 1.5 },
    });

    // At equal 3.0% gross rate, fee-waived pxpay wins both within-card (over physical_card) and across-cards (over a-foreign-fee-tie)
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

    // Explicit card-level foreignTransactionFeePercent: 0 marks physical_card as waived
    expect(foreignResult.topCombos[3]).toMatchObject({
      cardId: 'no-ftf-card',
      paymentMethod: 'physical_card',
      effectiveReturnRate: 2.5,
      foreignTransactionFee: { waived: true, ratePercent: 0 },
    });

    // Domestic scenario must NOT attach foreignTransactionFee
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

    // On validTo day (2026-06-30): still valid, not expired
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

    // Next day (2026-07-01): expired rule still ranks #1 at 4%, flagged as expired;
    // replaced base rule on card B does NOT falsely expire the dining combo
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

    // On general spend on 2026-07-01: card A only matched valid base rule (not expired),
    // while card B matched expired base rule (flagged expired, still computed at 0.5%)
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
