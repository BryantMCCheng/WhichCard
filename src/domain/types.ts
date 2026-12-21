export type PaymentMethod =
  | 'physical_card'
  | 'online_card'
  | 'apple_pay'
  | 'google_pay'
  | 'line_pay'
  | 'jkopay'
  | 'pxpay'
  | 'icashpay';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  physical_card: '實體刷卡',
  online_card: '線上刷卡',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
  line_pay: 'LINE Pay',
  jkopay: '街口支付',
  pxpay: '全支付',
  icashpay: 'icash Pay',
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
  isCashEquivalent?: boolean;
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

export type RewardPricingMode = 'percentage' | 'per_spend_unit';

export type CapPeriod =
  | 'per_transaction'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'campaign';

export const CAP_PERIOD_LABELS: Record<CapPeriod, string> = {
  per_transaction: '單筆',
  monthly: '每月',
  quarterly: '每季',
  yearly: '每年',
  campaign: '指定效期',
};

export interface RewardCap {
  amount: number;
  period?: CapPeriod;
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
  exclusiveGroup?: string;
  pricingMode?: RewardPricingMode;
  ratePercent?: number;
  spendPerUnitTwd?: number;
  currencyId: RewardCurrencyId;
  rewardCap?: RewardCap;
  minSpendTwd?: number;
  switchablePlanId?: string;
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
  version?: number;
  verifiedAt: string;
  officialUrl?: string;
  supportedPaymentMethods: PaymentMethod[];
  switchablePlans?: SwitchablePlan[];
  qualifications?: CardQualification[];
  foreignTransactionFeePercent?: number;
  foreignFeeWaivedPaymentMethods?: PaymentMethod[];
  rules: RewardRule[];
}

export interface RuleOverride {
  cardId: string;
  baseCatalogVersion: number;
  baseCardVersion: number;
  updatedAt: string;
  card: CardDefinition;
}

export type RuleOverrideMap = Record<string, RuleOverride>;

export interface CardCatalogStatus {
  isCustom: boolean;
  isOverridden: boolean;
  hasNewerBuiltInVersion: boolean;
  builtInVersion?: number;
  baseCardVersion?: number;
  baseCatalogVersion?: number;
}

export interface EffectiveCatalogResult {
  catalog: CardCatalog;
  cardStatuses: Record<string, CardCatalogStatus>;
}

export interface CardValidationResult {
  valid: boolean;
  errors: string[];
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
  spendAmount?: number;
  paymentMethodFilter?: PaymentMethod | null;
}

export interface CurrencyRewardEstimate {
  currencyId: RewardCurrencyId;
  currencyName: string;
  currencyUnitLabel: string;
  units: number;
  twd: number;
}

export interface CurrencyValuationEntry {
  currency: RewardCurrency;
  twdValue: number;
  defaultTwdValue: number;
  isCustom: boolean;
}

export interface RuleBreakdown {
  ruleId: string;
  label: string;
  layer: RewardLayer;
  bonusMode?: BonusMode;
  exclusiveGroup?: string;
  pricingMode: RewardPricingMode;
  ratePercent: number;
  spendPerUnitTwd?: number;
  effectiveRatePercent: number;
  currencyId: RewardCurrencyId;
  currencyName: string;
  currencyUnitLabel: string;
  rewardCap?: RewardCap;
  spendCeilingTwd: number | null;
  minSpendTwd?: number;
  appliedSpendTwd?: number;
  estimatedRewardUnits?: number;
  estimatedRewardTwd?: number;
  isCapped: boolean;
  isOverflowFromReplace?: boolean;
}

export interface UnmetMinSpendRule {
  ruleId: string;
  label: string;
  pricingMode?: RewardPricingMode;
  ratePercent: number;
  spendPerUnitTwd?: number;
  effectiveRatePercent: number;
  minSpendTwd: number;
  shortfallTwd: number;
}

export interface AlternativePaymentCombo {
  paymentMethod: PaymentMethod;
  effectiveReturnRate: number;
  headlineReturnRate: number;
  estimatedRewardTwd?: number;
  estimatedRewardUnits?: number;
  estimatedRewardsByCurrency?: CurrencyRewardEstimate[];
  currencyId: RewardCurrencyId;
  currencyName: string;
  currencyUnitLabel: string;
  spendCeilingTwd: number | null;
  matchedRuleIds: string[];
  ruleBreakdowns: RuleBreakdown[];
  unmetMinSpendRules: UnmetMinSpendRule[];
  requiresSwitchablePlan: boolean;
  switchablePlanId?: string;
  switchablePlanName?: string;
  foreignTransactionFeePercent: number;
  foreignTransactionFee?: ForeignTransactionFeeInfo;
  hasExpiredRules?: boolean;
  expiredRuleIds?: string[];
  generalSpendExcluded?: boolean;
}

export interface PaymentCombo {
  cardId: string;
  cardName: string;
  issuer: string;
  paymentMethod: PaymentMethod;
  effectiveReturnRate: number;
  headlineReturnRate: number;
  estimatedRewardTwd?: number;
  estimatedRewardUnits?: number;
  estimatedRewardsByCurrency?: CurrencyRewardEstimate[];
  currencyId: RewardCurrencyId;
  currencyName: string;
  currencyUnitLabel: string;
  spendCeilingTwd: number | null;
  matchedRuleIds: string[];
  ruleBreakdowns: RuleBreakdown[];
  unmetMinSpendRules: UnmetMinSpendRule[];
  otherPaymentMethods: AlternativePaymentCombo[];
  requiresSwitchablePlan: boolean;
  switchablePlanId?: string;
  switchablePlanName?: string;
  foreignTransactionFeePercent: number;
  foreignTransactionFee?: ForeignTransactionFeeInfo;
  hasExpiredRules?: boolean;
  expiredRuleIds?: string[];
  generalSpendExcluded?: boolean;
}

export interface EvaluateRewardsResult {
  scenario: SpendingScenario;
  spendAmount?: number;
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
