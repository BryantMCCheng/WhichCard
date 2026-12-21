import type {
  CardCatalog,
  Merchant,
  PaymentMethod,
  ScenarioSearchMatch,
  ScenarioSearchResult,
  SpendCategory,
  SpendChannel,
  SpendingScenario,
  SpendRegion,
} from './types';

export const CHANNEL_PAYMENT_METHODS: Record<SpendChannel, readonly PaymentMethod[]> = {
  in_person: [
    'physical_card',
    'apple_pay',
    'google_pay',
    'line_pay',
    'jkopay',
    'pxpay',
    'icashpay',
  ],
  online: ['online_card', 'apple_pay', 'google_pay', 'line_pay', 'jkopay'],
};

const ASCII_ALPHANUMERIC_RE = /^[a-z0-9]+$/;

interface CategoryHintRule {
  category?: SpendCategory;
  region?: SpendRegion;
  channel?: SpendChannel;
  keywords: readonly string[];
}

const FALLBACK_CATEGORY_HINTS: readonly CategoryHintRule[] = [
  {
    category: 'dining',
    keywords: [
      '拉麵',
      '麵',
      '飯',
      '火鍋',
      '燒肉',
      '燒烤',
      '便當',
      '小吃',
      '早餐',
      '早午餐',
      '午餐',
      '晚餐',
      '宵夜',
      '餐廳',
      '餐飲',
      '居酒屋',
      '牛排',
      '壽司',
      '咖哩',
      '水餃',
      '咖啡',
      '飲料',
      '手搖',
      '茶',
      '甜點',
      '烘焙',
      '麵包',
      '蛋糕',
      '冰',
      '食堂',
      '熱炒',
      '外送',
      'ramen',
      'cafe',
      'coffee',
      'bistro',
      'restaurant',
      'food',
      'dining',
    ],
  },
  {
    category: 'convenience_store',
    keywords: ['超商', '便利商店', '萊爾富', 'ok超商', 'cvs'],
  },
  {
    category: 'supermarket',
    keywords: [
      '超市',
      '量販',
      '賣場',
      '生鮮',
      '大潤發',
      '愛買',
      '家樂福',
      '美廉社',
      'market',
      'mart',
    ],
  },
  {
    category: 'online_shopping',
    keywords: [
      '網購',
      '電商',
      '官網',
      '商城',
      '購物網',
      '拍賣',
      '露天',
      '酷澎',
      'coupang',
      'amazon',
      'online',
      'shop',
    ],
  },
  {
    category: 'fuel',
    keywords: ['加油', '油站', '台亞', '全國加油', '台塑', 'gas', 'fuel'],
  },
  {
    category: 'transport',
    keywords: [
      '交通',
      '捷運',
      '公車',
      '計程車',
      '高鐵',
      '台鐵',
      '火車',
      '停車',
      '客運',
      'taxi',
      'mrt',
      'transport',
    ],
  },
  {
    category: 'utilities',
    keywords: ['繳費', '水費', '電費', '瓦斯', '電信', '電話費', '水電', '稅'],
  },
  {
    category: 'drugstore',
    keywords: ['藥妝', '藥局', '康是美', '屈臣氏', '寶雅', '大樹'],
  },
  {
    category: 'department_store',
    keywords: ['百貨', '新光', 'sogo', '遠百', '微風', '漢神', '101', 'mall'],
  },
  {
    region: 'foreign',
    channel: 'in_person',
    keywords: [
      '日本',
      '韓國',
      '東京',
      '大阪',
      '京都',
      '首爾',
      '泰國',
      '海外',
      '國外',
      '出國',
      '日幣',
      '韓幣',
      '美金',
      'foreign',
      'overseas',
    ],
  },
];

function normalizeSearchText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s\-_.'’/・·]+/g, '');
}

function isWithinEditDistanceOne(a: string, b: string): boolean {
  const lenDiff = Math.abs(a.length - b.length);
  if (lenDiff > 1) {
    return false;
  }
  if (a.length === b.length) {
    let mismatches = 0;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) {
        mismatches += 1;
        if (mismatches > 1) return false;
      }
    }
    return mismatches === 1;
  }

  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i += 1;
      j += 1;
    } else if (!skipped) {
      skipped = true;
      j += 1;
    } else {
      return false;
    }
  }
  return true;
}

function scoreTermMatch(queryNorm: string, term: string): number {
  const termNorm = normalizeSearchText(term);
  if (!termNorm) {
    return 0;
  }
  if (termNorm === queryNorm) {
    return 100;
  }
  if (termNorm.startsWith(queryNorm)) {
    return 85;
  }
  if (termNorm.includes(queryNorm)) {
    return 70;
  }
  if (
    queryNorm.length >= 4 &&
    ASCII_ALPHANUMERIC_RE.test(queryNorm) &&
    ASCII_ALPHANUMERIC_RE.test(termNorm) &&
    isWithinEditDistanceOne(queryNorm, termNorm)
  ) {
    return 50;
  }
  return 0;
}

export function merchantToScenario(merchant: Merchant): SpendingScenario {
  return {
    id: `merchant:${merchant.id}`,
    label: merchant.name,
    category: merchant.category,
    region: merchant.region,
    channel: merchant.channel,
    merchantId: merchant.id,
    aliases: merchant.aliases,
    ...(merchant.shortcutLabel ? { shortcutLabel: merchant.shortcutLabel } : {}),
    ...(merchant.quickShortcut ? { quickShortcut: merchant.quickShortcut } : {}),
    ...(merchant.generalSpendExclusion
      ? { generalSpendExclusion: merchant.generalSpendExclusion }
      : {}),
    ...(merchant.paymentAcceptance
      ? { paymentAcceptance: merchant.paymentAcceptance }
      : {}),
  };
}

export function getChannelPaymentMethods(channel: SpendChannel): PaymentMethod[] {
  return [...CHANNEL_PAYMENT_METHODS[channel]];
}

export function getQuickShortcuts(catalog: CardCatalog): SpendingScenario[] {
  const scenarioShortcuts = catalog.scenarios.filter((s) => s.quickShortcut);
  const merchantShortcuts = (catalog.merchants ?? [])
    .filter((m) => m.quickShortcut)
    .map(merchantToScenario);

  const combined = [...scenarioShortcuts, ...merchantShortcuts];
  if (combined.length > 0) {
    return combined;
  }
  return [...catalog.scenarios];
}

function buildFallbackScenarios(
  query: string,
  catalog: CardCatalog,
): SpendingScenario[] {
  const normalizedLower = query.trim().toLowerCase();
  const baseScenarios = catalog.scenarios;
  if (baseScenarios.length === 0) {
    return [];
  }

  const ordered: SpendingScenario[] = [];
  const seenIds = new Set<string>();
  const addScenario = (scenario: SpendingScenario | undefined) => {
    if (scenario && !seenIds.has(scenario.id)) {
      seenIds.add(scenario.id);
      ordered.push(scenario);
    }
  };

  for (const hint of FALLBACK_CATEGORY_HINTS) {
    if (hint.keywords.some((kw) => normalizedLower.includes(kw))) {
      const matched = baseScenarios.find((s) => {
        if (hint.category && s.category !== hint.category) return false;
        if (hint.region && s.region !== hint.region) return false;
        if (hint.channel && s.channel !== hint.channel) return false;
        return true;
      });
      addScenario(matched);
    }
  }

  // Always include domestic general spend as universal safe fallback
  addScenario(
    baseScenarios.find(
      (s) =>
        s.category === 'general' &&
        s.region === 'domestic' &&
        s.channel === 'in_person',
    ) ?? baseScenarios.find((s) => s.category === 'general'),
  );

  // Add common broad categories so user has clear options without dead ends
  const commonCategoryPriority: readonly string[] = [
    'domestic_dining',
    'online_shopping',
    'foreign_in_person',
  ];
  for (const id of commonCategoryPriority) {
    if (ordered.length >= 4) break;
    addScenario(baseScenarios.find((s) => s.id === id));
  }

  for (const s of baseScenarios) {
    if (ordered.length >= 4) break;
    addScenario(s);
  }

  return ordered;
}

export function searchScenarios(
  query: string,
  catalog: CardCatalog,
): ScenarioSearchResult {
  const trimmed = query.trim();
  const queryNorm = normalizeSearchText(trimmed);

  if (!queryNorm) {
    return {
      query: trimmed,
      matches: [],
      fallbackScenarios: [],
    };
  }

  const scored: Array<{
    score: number;
    kindRank: number;
    match: ScenarioSearchMatch;
  }> = [];

  for (const merchant of catalog.merchants ?? []) {
    const terms = [
      merchant.name,
      ...(merchant.shortcutLabel ? [merchant.shortcutLabel] : []),
      ...merchant.aliases,
    ];
    let bestScore = 0;
    let matchedAlias: string | undefined;
    for (const term of terms) {
      const score = scoreTermMatch(queryNorm, term);
      if (score > bestScore) {
        bestScore = score;
        matchedAlias = term !== merchant.name ? term : undefined;
      }
    }
    if (bestScore > 0) {
      scored.push({
        score: bestScore,
        kindRank: 0, // prefer curated merchant over generic category on tie
        match: {
          scenario: merchantToScenario(merchant),
          kind: 'merchant',
          merchant,
          ...(matchedAlias ? { matchedAlias } : {}),
        },
      });
    }
  }

  for (const scenario of catalog.scenarios) {
    const terms = [
      scenario.label,
      ...(scenario.shortcutLabel ? [scenario.shortcutLabel] : []),
      ...(scenario.aliases ?? []),
    ];
    let bestScore = 0;
    let matchedAlias: string | undefined;
    for (const term of terms) {
      const score = scoreTermMatch(queryNorm, term);
      if (score > bestScore) {
        bestScore = score;
        matchedAlias = term !== scenario.label ? term : undefined;
      }
    }
    if (bestScore > 0) {
      scored.push({
        score: bestScore,
        kindRank: 1,
        match: {
          scenario,
          kind: 'category',
          ...(matchedAlias ? { matchedAlias } : {}),
        },
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (a.kindRank !== b.kindRank) {
      return a.kindRank - b.kindRank;
    }
    return a.match.scenario.label.localeCompare(b.match.scenario.label, 'zh-Hant');
  });

  const matches = scored.map((item) => item.match);
  const fallbackScenarios =
    matches.length === 0 ? buildFallbackScenarios(trimmed, catalog) : [];

  return {
    query: trimmed,
    matches,
    fallbackScenarios,
  };
}
