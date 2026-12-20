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
  | 'utilities';

export type SpendRegion = 'domestic' | 'foreign';

export type SpendChannel = 'in_person' | 'online';

export interface SpendingScenario {
  id: string;
  label: string;
  category: SpendCategory;
  region: SpendRegion;
  channel: SpendChannel;
  merchantId?: string;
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

export type CapPeriod =
  | 'per_transaction'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'campaign';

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
  ratePercent: number;
  currencyId: RewardCurrencyId;
  rewardCap?: RewardCap;
  minSpendTwd?: number;
  switchablePlanId?: string;
  categories?: SpendCategory[];
  regions?: SpendRegion[];
  channels?: SpendChannel[];
  paymentMethods?: PaymentMethod[];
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
  foreignTransactionFeePercent?: number;
  foreignFeeWaivedPaymentMethods?: PaymentMethod[];
  rules: RewardRule[];
}

export interface CardCatalog {
  version: number;
  updatedAt: string;
  currencies: RewardCurrency[];
  scenarios: SpendingScenario[];
  cards: CardDefinition[];
}

export interface Wallet {
  cardIds: string[];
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
}

export interface RuleBreakdown {
  ruleId: string;
  label: string;
  layer: RewardLayer;
  bonusMode?: BonusMode;
  exclusiveGroup?: string;
  ratePercent: number;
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
  ratePercent: number;
  effectiveRatePercent: number;
  minSpendTwd: number;
  shortfallTwd: number;
}

export interface AlternativePaymentCombo {
  paymentMethod: PaymentMethod;
  effectiveReturnRate: number;
  headlineReturnRate: number;
  estimatedRewardTwd?: number;
  currencyId: RewardCurrencyId;
  currencyName: string;
  spendCeilingTwd: number | null;
  matchedRuleIds: string[];
  ruleBreakdowns: RuleBreakdown[];
  unmetMinSpendRules: UnmetMinSpendRule[];
  requiresSwitchablePlan: boolean;
  switchablePlanId?: string;
  foreignTransactionFeePercent: number;
}

export interface PaymentCombo {
  cardId: string;
  cardName: string;
  issuer: string;
  paymentMethod: PaymentMethod;
  effectiveReturnRate: number;
  headlineReturnRate: number;
  estimatedRewardTwd?: number;
  currencyId: RewardCurrencyId;
  currencyName: string;
  spendCeilingTwd: number | null;
  matchedRuleIds: string[];
  ruleBreakdowns: RuleBreakdown[];
  unmetMinSpendRules: UnmetMinSpendRule[];
  otherPaymentMethods: AlternativePaymentCombo[];
  requiresSwitchablePlan: boolean;
  switchablePlanId?: string;
  foreignTransactionFeePercent: number;
}

export interface EvaluateRewardsResult {
  scenario: SpendingScenario;
  spendAmount?: number;
  topCombos: PaymentCombo[];
  unownedBestCombo?: PaymentCombo | null;
}
