export type PaymentMethod =
  | 'physical_card'
  | 'online_card'
  | 'apple_pay'
  | 'google_pay'
  | 'line_pay'
  | 'jkopay'
  | 'pxpay';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  physical_card: '實體刷卡',
  online_card: '線上刷卡',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
  line_pay: 'LINE Pay',
  jkopay: '街口支付',
  pxpay: '全支付',
};

export type SpendCategory =
  | 'general'
  | 'dining'
  | 'convenience_store'
  | 'supermarket'
  | 'online_shopping'
  | 'fuel'
  | 'transport'
  | 'department_store'
  | 'drugstore'
  | 'travel'
  | 'utilities'
  | 'streaming';

export const SPEND_CATEGORY_LABELS: Record<SpendCategory, string> = {
  general: '一般消費',
  dining: '餐飲美食',
  convenience_store: '便利超商',
  supermarket: '量販超市',
  online_shopping: '網購電商',
  fuel: '加油',
  transport: '大眾交通',
  department_store: '百貨購物',
  drugstore: '藥妝美妝',
  travel: '旅遊訂房',
  utilities: '水電繳費',
  streaming: '影音串流',
};

export type SpendRegion = 'domestic' | 'foreign';

export type SpendChannel = 'in_person' | 'online';

export interface GeneralSpendExclusion {
  paymentMethods?: PaymentMethod[];
  reason?: string;
}

export interface MerchantPaymentAcceptance {
  acceptedPaymentMethods?: PaymentMethod[];
  acceptedPhysicalIssuers?: string[];
  acceptedIssuers?: string[];
  acceptedCardIds?: string[];
  note?: string;
}

export interface Merchant {
  id: string;
  name: string;
  aliases: string[];
  category: SpendCategory;
  region: SpendRegion;
  channel: SpendChannel;
  shortcutLabel?: string;
  quickShortcut?: boolean;
  generalSpendExclusion?: GeneralSpendExclusion;
  paymentAcceptance?: MerchantPaymentAcceptance;
}

export interface SpendingScenario {
  id: string;
  label: string;
  category: SpendCategory;
  region: SpendRegion;
  channel: SpendChannel;
  merchantId?: string;
  aliases?: string[];
  shortcutLabel?: string;
  quickShortcut?: boolean;
  generalSpendExclusion?: GeneralSpendExclusion;
  paymentAcceptance?: MerchantPaymentAcceptance;
}

export type RewardCurrencyId =
  | 'cashback'
  | 'line_points'
  | 'tree_points'
  | 'taishin_points'
  | 'fubon_mo_points'
  | 'openpoint'
  | 'miles'
  | (string & {});

export interface RewardCurrency {
  id: RewardCurrencyId;
  name: string;
  defaultTwdValue: number;
  unitLabel: string;
}

export type RewardLayer = 'base' | 'bonus';

export type BonusMode = 'additive' | 'replace';

export interface SwitchablePlan {
  id: string;
  name: string;
  description?: string;
}

export interface CardQualification {
  id: string;
  label: string;
  description?: string;
  group?: string;
  groupLabel?: string;
  defaultSelected?: boolean;
}

export interface ForeignTransactionFeeInfo {
  waived: boolean;
  ratePercent: number;
}

export interface RuleValidity {
  validFrom?: string;
  validTo?: string;
}

export interface RewardRule {
  id: string;
  label: string;
  layer: RewardLayer;
  bonusMode?: BonusMode;
  ratePercent: number;
  currencyId: RewardCurrencyId;
  categories?: SpendCategory[];
  regions?: SpendRegion[];
  channels?: SpendChannel[];
  paymentMethods?: PaymentMethod[];
  planId?: string;
  requiredQualificationIds?: string[];
  foreignTransactionFeePercent?: number;
  merchantIds?: string[];
  excludedMerchantIds?: string[];
  excludedCategories?: SpendCategory[];
  appliesToExcludedSpend?: boolean;
  validity?: RuleValidity;
}

export interface CardValiditySummary {
  summaryText: string;
  earliestValidFrom?: string;
  earliestValidTo?: string;
  latestValidTo?: string;
  hasExpiredRule: boolean;
}

export interface CardDefinition {
  id: string;
  name: string;
  issuer: string;
  version: number;
  verifiedAt: string;
  supportedPaymentMethods: PaymentMethod[];
  switchablePlans?: SwitchablePlan[];
  qualifications?: CardQualification[];
  foreignTransactionFeePercent?: number;
  foreignFeeWaivedPaymentMethods?: PaymentMethod[];
  rules: RewardRule[];
}

export interface CardCatalog {
  version: number;
  updatedAt: string;
  currencies: RewardCurrency[];
  scenarios: SpendingScenario[];
  merchants?: Merchant[];
  cards: CardDefinition[];
}

export interface Wallet {
  cardIds: string[];
  cardQualifications?: Record<string, string[]>;
}

export interface WalletState {
  wallet: Wallet;
  isInitialized: boolean;
}

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Clock {
  now(): Date;
}

export interface EvaluateRewardsInput {
  scenario: SpendingScenario;
  catalog: CardCatalog;
  wallet: Wallet;
  valuations?: Record<string, number>;
  clock?: Clock;
  topN?: number;
  paymentMethodFilter?: PaymentMethod | null;
}

export interface PaymentCombo {
  cardId: string;
  cardName: string;
  issuer: string;
  paymentMethod: PaymentMethod;
  effectiveReturnRate: number;
  currencyId: RewardCurrencyId;
  currencyName: string;
  matchedRuleIds: string[];
  switchablePlanId?: string;
  switchablePlanName?: string;
  foreignTransactionFee?: ForeignTransactionFeeInfo;
  hasExpiredRules?: boolean;
  expiredRuleIds?: string[];
  generalSpendExcluded?: boolean;
}

export interface EvaluateRewardsResult {
  scenario: SpendingScenario;
  topCombos: PaymentCombo[];
  unownedBestCombo?: PaymentCombo | null;
  resolvedMerchant?: Merchant;
  paymentAcceptance?: MerchantPaymentAcceptance;
  generalSpendExclusion?: GeneralSpendExclusion;
}

export interface ScenarioSearchMatch {
  scenario: SpendingScenario;
  kind: 'merchant' | 'category';
  merchant?: Merchant;
  matchedAlias?: string;
}

export interface ScenarioSearchResult {
  query: string;
  matches: ScenarioSearchMatch[];
  fallbackScenarios: SpendingScenario[];
}
