import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  CAP_PERIOD_LABELS,
  PAYMENT_METHOD_LABELS,
  SPEND_CATEGORY_LABELS,
  resolvePricingMode,
  validateCardDefinition,
  type BonusMode,
  type CapPeriod,
  type CardCatalog,
  type CardDefinition,
  type CardQualification,
  type PaymentMethod,
  type RewardPricingMode,
  type RewardRule,
  type SpendCategory,
  type SwitchablePlan,
} from '../../domain';

export type CardEditorMode = 'create' | 'edit-custom' | 'override';

export interface CardEditorProps {
  mode: CardEditorMode;
  catalog: CardCatalog;
  initialCard?: CardDefinition;
  todayIso: string;
  onSave: (card: CardDefinition) => void;
  onCancel: () => void;
}

const ALL_PAYMENT_METHODS: readonly PaymentMethod[] = [
  'physical_card',
  'online_card',
  'apple_pay',
  'google_pay',
  'line_pay',
  'jkopay',
  'pxpay',
];

const DEFAULT_CUSTOM_PAYMENT_METHODS: PaymentMethod[] = [
  'physical_card',
  'online_card',
  'apple_pay',
  'google_pay',
  'line_pay',
  'jkopay',
];

const EXCLUSION_CATEGORY_OPTIONS: readonly SpendCategory[] = [
  'utilities',
  'supermarket',
  'convenience_store',
];

interface BonusDraft {
  key: string;
  id: string;
  label: string;
  pricingMode: RewardPricingMode;
  ratePercent: string;
  spendPerUnitTwd: string;
  bonusMode: BonusMode;
  currencyId: string;
  category: SpendCategory | '';
  paymentMethod: PaymentMethod | '';
  capAmount: string;
  capPeriod: CapPeriod;
  minSpendTwd: string;
  switchablePlanId: string;
  requiredQualificationIds: string[];
  appliesToExcludedSpend: boolean;
  validFrom: string;
  validTo: string;
  originalRule?: RewardRule;
}

function makeKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function findInitialBaseRules(card?: CardDefinition): {
  domesticBase?: RewardRule;
  foreignBase?: RewardRule;
  otherBaseRules: RewardRule[];
} {
  if (!card) {
    return { otherBaseRules: [] };
  }
  const baseRules = card.rules.filter((r) => r.layer === 'base');
  const domesticBase = baseRules.find(
    (r) => !r.regions || r.regions.includes('domestic'),
  );
  const foreignBase = baseRules.find(
    (r) => !r.regions || r.regions.includes('foreign'),
  );
  const used = new Set<string>();
  if (domesticBase) used.add(domesticBase.id);
  if (foreignBase) used.add(foreignBase.id);
  return {
    domesticBase,
    foreignBase,
    otherBaseRules: baseRules.filter((r) => !used.has(r.id)),
  };
}

function toBonusDraft(rule: RewardRule, defaultCurrencyId: string): BonusDraft {
  const pricingMode = resolvePricingMode(rule);
  return {
    key: rule.id || makeKey('bonus'),
    id: rule.id,
    label: rule.label,
    pricingMode,
    ratePercent: rule.ratePercent !== undefined ? String(rule.ratePercent) : '',
    spendPerUnitTwd:
      rule.spendPerUnitTwd !== undefined ? String(rule.spendPerUnitTwd) : '',
    bonusMode: rule.bonusMode ?? 'additive',
    currencyId: rule.currencyId || defaultCurrencyId,
    category: rule.categories?.[0] ?? '',
    paymentMethod: rule.paymentMethods?.[0] ?? '',
    capAmount: rule.rewardCap ? String(rule.rewardCap.amount) : '',
    capPeriod: rule.rewardCap?.period ?? 'monthly',
    minSpendTwd: rule.minSpendTwd !== undefined ? String(rule.minSpendTwd) : '',
    switchablePlanId: rule.planId ?? rule.switchablePlanId ?? '',
    requiredQualificationIds: rule.requiredQualificationIds
      ? [...rule.requiredQualificationIds]
      : [],
    appliesToExcludedSpend: Boolean(rule.appliesToExcludedSpend),
    validFrom: rule.validity?.validFrom ?? '',
    validTo: rule.validity?.validTo ?? '',
    originalRule: rule,
  };
}

export function CardEditor({
  mode,
  catalog,
  initialCard,
  todayIso,
  onSave,
  onCancel,
}: CardEditorProps) {
  const defaultCurrencyId = catalog.currencies[0]?.id ?? 'cashback';
  const initialBases = findInitialBaseRules(initialCard);

  const [name, setName] = useState(initialCard?.name ?? '');
  const [issuer, setIssuer] = useState(initialCard?.issuer ?? '');
  const [currencyId, setCurrencyId] = useState(
    initialBases.domesticBase?.currencyId ??
      initialBases.foreignBase?.currencyId ??
      defaultCurrencyId,
  );
  const [domesticPricingMode, setDomesticPricingMode] = useState<RewardPricingMode>(
    initialBases.domesticBase
      ? resolvePricingMode(initialBases.domesticBase)
      : 'percentage',
  );
  const [domesticRate, setDomesticRate] = useState(
    initialBases.domesticBase
      ? initialBases.domesticBase.ratePercent !== undefined
        ? String(initialBases.domesticBase.ratePercent)
        : ''
      : '1',
  );
  const [domesticSpendPerUnit, setDomesticSpendPerUnit] = useState(
    initialBases.domesticBase?.spendPerUnitTwd !== undefined
      ? String(initialBases.domesticBase.spendPerUnitTwd)
      : '',
  );
  const [foreignPricingMode, setForeignPricingMode] = useState<RewardPricingMode>(
    initialBases.foreignBase
      ? resolvePricingMode(initialBases.foreignBase)
      : 'percentage',
  );
  const [foreignRate, setForeignRate] = useState(
    initialBases.foreignBase
      ? initialBases.foreignBase.ratePercent !== undefined
        ? String(initialBases.foreignBase.ratePercent)
        : ''
      : '2',
  );
  const [foreignSpendPerUnit, setForeignSpendPerUnit] = useState(
    initialBases.foreignBase?.spendPerUnitTwd !== undefined
      ? String(initialBases.foreignBase.spendPerUnitTwd)
      : '',
  );
  const [supportedPaymentMethods, setSupportedPaymentMethods] = useState<
    PaymentMethod[]
  >(
    initialCard?.supportedPaymentMethods
      ? [...initialCard.supportedPaymentMethods]
      : [...DEFAULT_CUSTOM_PAYMENT_METHODS],
  );
  const [foreignFeePercent, setForeignFeePercent] = useState(
    initialCard?.foreignTransactionFeePercent !== undefined
      ? String(initialCard.foreignTransactionFeePercent)
      : '',
  );
  const [excludedCategories, setExcludedCategories] = useState<SpendCategory[]>(
    () => {
      const fromBase = initialBases.domesticBase?.excludedCategories ?? [];
      return [...fromBase];
    },
  );
  const [switchablePlans, setSwitchablePlans] = useState<SwitchablePlan[]>(
    initialCard?.switchablePlans ? [...initialCard.switchablePlans] : [],
  );
  const [qualifications, setQualifications] = useState<CardQualification[]>(
    initialCard?.qualifications ? [...initialCard.qualifications] : [],
  );
  const [bonusRules, setBonusRules] = useState<BonusDraft[]>(() =>
    (initialCard?.rules ?? [])
      .filter((r) => r.layer === 'bonus')
      .map((r) => toBonusDraft(r, defaultCurrencyId)),
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const formTitle =
    mode === 'create'
      ? '新增自訂卡片'
      : mode === 'edit-custom'
        ? '編輯自訂卡片'
        : `覆寫內建卡片：${initialCard?.name ?? ''}`;

  const submitLabel = mode === 'override' ? '儲存規則覆寫' : '儲存卡片';

  const handleTogglePaymentMethod = (method: PaymentMethod) => {
    setSupportedPaymentMethods((prev) =>
      prev.includes(method)
        ? prev.filter((item) => item !== method)
        : [...prev, method],
    );
  };

  const handleToggleExcludedCategory = (cat: SpendCategory) => {
    setExcludedCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat],
    );
  };

  const handleAddBonusRule = () => {
    const newId = makeKey('bonus');
    setBonusRules((prev) => [
      ...prev,
      {
        key: newId,
        id: newId,
        label: '',
        pricingMode: 'percentage',
        ratePercent: '0',
        spendPerUnitTwd: '',
        bonusMode: 'additive',
        currencyId,
        category: '',
        paymentMethod: '',
        capAmount: '',
        capPeriod: 'monthly',
        minSpendTwd: '',
        switchablePlanId: '',
        requiredQualificationIds: [],
        appliesToExcludedSpend: false,
        validFrom: '',
        validTo: '',
      },
    ]);
  };

  const handleUpdateBonus = (
    key: string,
    patch: Partial<BonusDraft>,
  ) => {
    setBonusRules((prev) =>
      prev.map((rule) => (rule.key === key ? { ...rule, ...patch } : rule)),
    );
  };

  const handleRemoveBonus = (key: string) => {
    setBonusRules((prev) => prev.filter((rule) => rule.key !== key));
  };

  const handleToggleBonusQualification = (key: string, qualId: string) => {
    setBonusRules((prev) =>
      prev.map((rule) => {
        if (rule.key !== key) return rule;
        const exists = rule.requiredQualificationIds.includes(qualId);
        return {
          ...rule,
          requiredQualificationIds: exists
            ? rule.requiredQualificationIds.filter((id) => id !== qualId)
            : [...rule.requiredQualificationIds, qualId],
        };
      }),
    );
  };

  const handleAddPlan = () => {
    setSwitchablePlans((prev) => [
      ...prev,
      { id: makeKey('plan'), name: '' },
    ]);
  };

  const handleAddQualification = () => {
    setQualifications((prev) => [
      ...prev,
      { id: makeKey('qual'), label: '', defaultSelected: true },
    ]);
  };

  const parseNumberField = (value: string, fallback = 0): number => {
    const trimmed = value.trim();
    if (trimmed === '') return fallback;
    return Number(trimmed);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const parsedDomesticRate = parseNumberField(domesticRate, 0);
    const parsedDomesticSpend = parseNumberField(domesticSpendPerUnit, 0);
    const parsedForeignRate = parseNumberField(foreignRate, 0);
    const parsedForeignSpend = parseNumberField(foreignSpendPerUnit, 0);
    const cardId = initialCard?.id ?? makeKey('custom-card');

    const domesticPricingFields =
      domesticPricingMode === 'per_spend_unit'
        ? {
            pricingMode: 'per_spend_unit' as const,
            ratePercent: undefined,
            spendPerUnitTwd: parsedDomesticSpend,
          }
        : {
            pricingMode: 'percentage' as const,
            ratePercent: parsedDomesticRate,
            spendPerUnitTwd: undefined,
          };

    const foreignPricingFields =
      foreignPricingMode === 'per_spend_unit'
        ? {
            pricingMode: 'per_spend_unit' as const,
            ratePercent: undefined,
            spendPerUnitTwd: parsedForeignSpend,
          }
        : {
            pricingMode: 'percentage' as const,
            ratePercent: parsedForeignRate,
            spendPerUnitTwd: undefined,
          };

    const rules: RewardRule[] = [];
    const baseExclusions =
      excludedCategories.length > 0 ? excludedCategories : undefined;

    const sameBaseRule =
      initialBases.domesticBase &&
      initialBases.foreignBase &&
      initialBases.domesticBase.id === initialBases.foreignBase.id &&
      domesticPricingMode === foreignPricingMode &&
      (domesticPricingMode === 'per_spend_unit'
        ? parsedDomesticSpend === parsedForeignSpend
        : parsedDomesticRate === parsedForeignRate);

    if (sameBaseRule && initialBases.domesticBase) {
      rules.push({
        ...initialBases.domesticBase,
        ...domesticPricingFields,
        currencyId,
        excludedCategories: baseExclusions,
      });
    } else {
      rules.push({
        ...(initialBases.domesticBase ?? {
          id: `${cardId}-base-domestic`,
          label: '國內基本回饋',
          layer: 'base' as const,
        }),
        regions: ['domestic'],
        ...domesticPricingFields,
        currencyId,
        excludedCategories: baseExclusions,
      });
      rules.push({
        ...(initialBases.foreignBase ?? {
          id: `${cardId}-base-foreign`,
          label: '海外基本回饋',
          layer: 'base' as const,
        }),
        id:
          initialBases.foreignBase &&
          initialBases.domesticBase &&
          initialBases.foreignBase.id === initialBases.domesticBase.id
            ? `${cardId}-base-foreign`
            : (initialBases.foreignBase?.id ?? `${cardId}-base-foreign`),
        regions: ['foreign'],
        ...foreignPricingFields,
        currencyId,
      });
    }

    for (const extraBase of initialBases.otherBaseRules) {
      rules.push(extraBase);
    }

    const cleanedPlans = switchablePlans
      .map((p) => ({ ...p, name: p.name.trim() }))
      .filter((p) => p.name.length > 0);
    const cleanedQualifications = qualifications
      .map((q) => ({ ...q, label: q.label.trim() }))
      .filter((q) => q.label.length > 0);

    for (const draft of bonusRules) {
      const capTrimmed = draft.capAmount.trim();
      const minSpendTrimmed = draft.minSpendTwd.trim();
      const hasValidity =
        draft.validFrom.trim().length > 0 || draft.validTo.trim().length > 0;

      const original = draft.originalRule;
      const categoryList = draft.category
        ? original?.categories &&
          original.categories.length > 1 &&
          original.categories[0] === draft.category
          ? original.categories
          : [draft.category]
        : undefined;
      const paymentMethodList = draft.paymentMethod
        ? original?.paymentMethods &&
          original.paymentMethods.length > 1 &&
          original.paymentMethods[0] === draft.paymentMethod
          ? original.paymentMethods
          : [draft.paymentMethod]
        : undefined;

      const builtRule: RewardRule = {
        ...original,
        id: draft.id,
        label: draft.label,
        layer: 'bonus',
        bonusMode: draft.bonusMode,
        pricingMode: draft.pricingMode,
        ratePercent:
          draft.pricingMode === 'percentage'
            ? parseNumberField(draft.ratePercent, 0)
            : undefined,
        spendPerUnitTwd:
          draft.pricingMode === 'per_spend_unit'
            ? parseNumberField(draft.spendPerUnitTwd, 0)
            : undefined,
        currencyId: draft.currencyId || currencyId,
        categories: categoryList,
        paymentMethods: paymentMethodList,
        rewardCap:
          capTrimmed !== ''
            ? { amount: Number(capTrimmed), period: draft.capPeriod }
            : undefined,
        minSpendTwd:
          minSpendTrimmed !== '' ? Number(minSpendTrimmed) : undefined,
        switchablePlanId: undefined,
        planId: draft.switchablePlanId || undefined,
        requiredQualificationIds:
          draft.requiredQualificationIds.length > 0
            ? [...draft.requiredQualificationIds]
            : undefined,
        appliesToExcludedSpend: draft.appliesToExcludedSpend || undefined,
        validity: hasValidity
          ? {
              ...(draft.validFrom.trim()
                ? { validFrom: draft.validFrom.trim() }
                : {}),
              ...(draft.validTo.trim()
                ? { validTo: draft.validTo.trim() }
                : {}),
            }
          : undefined,
      };
      rules.push(builtRule);
    }

    const trimmedFee = foreignFeePercent.trim();
    const candidateCard: CardDefinition = {
      ...(initialCard ?? {}),
      id: cardId,
      name: name.trim(),
      issuer: issuer.trim(),
      verifiedAt: todayIso,
      supportedPaymentMethods:
        supportedPaymentMethods.length > 0
          ? supportedPaymentMethods
          : ['physical_card'],
      ...(cleanedPlans.length > 0 ? { switchablePlans: cleanedPlans } : { switchablePlans: undefined }),
      ...(cleanedQualifications.length > 0
        ? { qualifications: cleanedQualifications }
        : { qualifications: undefined }),
      foreignTransactionFeePercent:
        trimmedFee !== '' ? Number(trimmedFee) : undefined,
      rules,
    };

    const validation = validateCardDefinition(candidateCard);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors([]);
    onSave(candidateCard);
  };

  return (
    <form
      aria-label={formTitle}
      noValidate
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border-2 border-slate-900 bg-white p-4 shadow-sm dark:border-emerald-400 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <h3 className="text-base font-bold text-slate-950 dark:text-white">
          {formTitle}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          關閉
        </button>
      </div>

      {errors.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
        >
          <p className="font-bold">請修正以下欄位：</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {errors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Default concise fields */}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>卡名 *</span>
          <input
            type="text"
            aria-label="卡名"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：我的地方神卡"
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-normal text-slate-950 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>發卡行</span>
          <input
            type="text"
            aria-label="發卡行"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
            placeholder="例如：國泰世華"
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-normal text-slate-950 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
          />
        </label>
      </div>

      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>國內計價方式</span>
                <select
                  aria-label="國內基本計價方式"
                  value={domesticPricingMode}
                  onChange={(e) =>
                    setDomesticPricingMode(e.target.value as RewardPricingMode)
                  }
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-normal text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
                >
                  <option value="percentage">百分比 %</option>
                  <option value="per_spend_unit">每 N 元 1 哩／點</option>
                </select>
              </label>

              {domesticPricingMode === 'per_spend_unit' ? (
                <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>國內每 N 元 1 單位</span>
                  <input
                    type="number"
                    step="0.1"
                    aria-label="國內每單位消費金額 (元)"
                    value={domesticSpendPerUnit}
                    onChange={(e) => setDomesticSpendPerUnit(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-normal tabular-nums text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
                  />
                </label>
              ) : (
                <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>國內基本回饋 (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    aria-label="國內基本回饋 (%)"
                    value={domesticRate}
                    onChange={(e) => setDomesticRate(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-normal tabular-nums text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>海外計價方式</span>
                <select
                  aria-label="海外基本計價方式"
                  value={foreignPricingMode}
                  onChange={(e) =>
                    setForeignPricingMode(e.target.value as RewardPricingMode)
                  }
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-normal text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
                >
                  <option value="percentage">百分比 %</option>
                  <option value="per_spend_unit">每 N 元 1 哩／點</option>
                </select>
              </label>

              {foreignPricingMode === 'per_spend_unit' ? (
                <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>海外每 N 元 1 單位</span>
                  <input
                    type="number"
                    step="0.1"
                    aria-label="海外每單位消費金額 (元)"
                    value={foreignSpendPerUnit}
                    onChange={(e) => setForeignSpendPerUnit(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-normal tabular-nums text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
                  />
                </label>
              ) : (
                <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>海外基本回饋 (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    aria-label="海外基本回饋 (%)"
                    value={foreignRate}
                    onChange={(e) => setForeignRate(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-normal tabular-nums text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        <label className="block space-y-1 text-xs font-semibold text-slate-700 sm:max-w-xs dark:text-slate-300">
          <span>回饋幣別</span>
          <select
            aria-label="回饋幣別"
            value={currencyId}
            onChange={(e) => setCurrencyId(e.target.value)}
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-normal text-slate-950 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
          >
            {catalog.currencies.map((currency) => (
              <option key={currency.id} value={currency.id}>
                {currency.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Quick bonus rules */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
            加碼回饋規則（{bonusRules.length}）
          </h4>
          <button
            type="button"
            onClick={handleAddBonusRule}
            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-emerald-600 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            新增條件加碼
          </button>
        </div>

        {bonusRules.length > 0 && (
          <div className="space-y-3">
            {bonusRules.map((draft, idx) => {
              const num = idx + 1;
              return (
                <div
                  key={draft.key}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      加碼規則 {num}
                    </span>
                    <button
                      type="button"
                      aria-label={`移除加碼規則 ${num}`}
                      onClick={() => handleRemoveBonus(draft.key)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      移除
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      aria-label={`加碼規則 ${num} 名稱`}
                      placeholder="規則名稱（例如：餐飲加碼）"
                      value={draft.label}
                      onChange={(e) =>
                        handleUpdateBonus(draft.key, { label: e.target.value })
                      }
                      className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label={`加碼規則 ${num} 類別`}
                        value={draft.category}
                        onChange={(e) =>
                          handleUpdateBonus(draft.key, {
                            category: e.target.value as SpendCategory | '',
                          })
                        }
                        className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      >
                        <option value="">不限類別</option>
                        {Object.entries(SPEND_CATEGORY_LABELS).map(
                          ([catId, label]) => (
                            <option key={catId} value={catId}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>

                      <select
                        aria-label={`加碼規則 ${num} 支付方式`}
                        value={draft.paymentMethod}
                        onChange={(e) =>
                          handleUpdateBonus(draft.key, {
                            paymentMethod: e.target.value as PaymentMethod | '',
                          })
                        }
                        className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      >
                        <option value="">不限支付</option>
                        {ALL_PAYMENT_METHODS.map((pm) => (
                          <option key={pm} value={pm}>
                            {PAYMENT_METHOD_LABELS[pm]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>計價方式</span>
                      <select
                        aria-label={`加碼規則 ${num} 計價方式`}
                        value={draft.pricingMode}
                        onChange={(e) =>
                          handleUpdateBonus(draft.key, {
                            pricingMode: e.target.value as RewardPricingMode,
                          })
                        }
                        className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      >
                        <option value="percentage">百分比 %</option>
                        <option value="per_spend_unit">每 N 元 1 哩／點</option>
                      </select>
                    </label>

                    {draft.pricingMode === 'per_spend_unit' ? (
                      <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        <span>每 N 元 1 單位</span>
                        <input
                          type="number"
                          step="0.1"
                          aria-label={`加碼規則 ${num} 每單位消費金額 (元)`}
                          value={draft.spendPerUnitTwd}
                          onChange={(e) =>
                            handleUpdateBonus(draft.key, {
                              spendPerUnitTwd: e.target.value,
                            })
                          }
                          className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                    ) : (
                      <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        <span>回饋率 (%)</span>
                        <input
                          type="number"
                          step="0.1"
                          aria-label={`加碼規則 ${num} 回饋率 (%)`}
                          value={draft.ratePercent}
                          onChange={(e) =>
                            handleUpdateBonus(draft.key, {
                              ratePercent: e.target.value,
                            })
                          }
                          className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                    )}

                    <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>計算模式</span>
                      <select
                        aria-label={`加碼規則 ${num} 計算模式`}
                        value={draft.bonusMode}
                        onChange={(e) =>
                          handleUpdateBonus(draft.key, {
                            bonusMode: e.target.value as BonusMode,
                          })
                        }
                        className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      >
                        <option value="additive">額外疊加</option>
                        <option value="replace">取代基礎</option>
                      </select>
                    </label>

                    <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>上限 (選填)</span>
                      <input
                        type="number"
                        aria-label={`加碼規則 ${num} 上限`}
                        placeholder="無上限"
                        value={draft.capAmount}
                        onChange={(e) =>
                          handleUpdateBonus(draft.key, {
                            capAmount: e.target.value,
                          })
                        }
                        className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums text-slate-950 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </label>
                  </div>

                  {showAdvanced && (
                    <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          <span>效期起日</span>
                          <input
                            type="date"
                            aria-label={`加碼規則 ${num} 效期起日`}
                            value={draft.validFrom}
                            onChange={(e) =>
                              handleUpdateBonus(draft.key, {
                                validFrom: e.target.value,
                              })
                            }
                            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </label>
                        <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          <span>效期迄日</span>
                          <input
                            type="date"
                            aria-label={`加碼規則 ${num} 效期迄日`}
                            value={draft.validTo}
                            onChange={(e) =>
                              handleUpdateBonus(draft.key, {
                                validTo: e.target.value,
                              })
                            }
                            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </label>
                        <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          <span>上限週期</span>
                          <select
                            aria-label={`加碼規則 ${num} 上限週期`}
                            value={draft.capPeriod}
                            onChange={(e) =>
                              handleUpdateBonus(draft.key, {
                                capPeriod: e.target.value as CapPeriod,
                              })
                            }
                            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          >
                            {Object.entries(CAP_PERIOD_LABELS).map(
                              ([period, label]) => (
                                <option key={period} value={period}>
                                  {label}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          <span>綁定切換方案</span>
                          <select
                            aria-label={`加碼規則 ${num} 切換方案`}
                            value={draft.switchablePlanId}
                            onChange={(e) =>
                              handleUpdateBonus(draft.key, {
                                switchablePlanId: e.target.value,
                              })
                            }
                            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          >
                            <option value="">不限定</option>
                            {switchablePlans.map((plan) => (
                              <option key={plan.id} value={plan.id}>
                                {plan.name || plan.id}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="space-y-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          <span>單筆低消 (元)</span>
                          <input
                            type="number"
                            aria-label={`加碼規則 ${num} 單筆低消`}
                            placeholder="無門檻"
                            value={draft.minSpendTwd}
                            onChange={(e) =>
                              handleUpdateBonus(draft.key, {
                                minSpendTwd: e.target.value,
                              })
                            }
                            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </label>
                      </div>

                      <fieldset
                        aria-label={`加碼規則 ${num} 卡片資格`}
                        className="space-y-1.5"
                      >
                        <legend className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          所需卡片資格（可複選）
                        </legend>
                        {qualifications.length === 0 ? (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            尚未設定卡片資格
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {qualifications.map((qual) => {
                              const checked =
                                draft.requiredQualificationIds.includes(qual.id);
                              return (
                                <label
                                  key={qual.id}
                                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      handleToggleBonusQualification(
                                        draft.key,
                                        qual.id,
                                      )
                                    }
                                    className="h-3.5 w-3.5 accent-emerald-600 dark:accent-emerald-400"
                                  />
                                  <span>{qual.label || qual.id}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </fieldset>

                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={draft.appliesToExcludedSpend}
                          onChange={(e) =>
                            handleUpdateBonus(draft.key, {
                              appliesToExcludedSpend: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded accent-emerald-600 dark:accent-emerald-400"
                        />
                        <span>適用於非一般消費排除場景</span>
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Expandable advanced section (progressive disclosure) */}
      <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="flex min-h-10 w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <span>進階設定（切換方案、卡片資格、非一般消費排除、規則效期）</span>
          {showAdvanced ? (
            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-700 dark:bg-slate-800/30">
            {/* Supported payment methods */}
            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-slate-700 dark:text-slate-300">
                支援支付方式
              </legend>
              <div className="flex flex-wrap gap-2">
                {ALL_PAYMENT_METHODS.map((pm) => {
                  const checked = supportedPaymentMethods.includes(pm);
                  return (
                    <label
                      key={pm}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleTogglePaymentMethod(pm)}
                        className="h-3.5 w-3.5 accent-emerald-600 dark:accent-emerald-400"
                      />
                      <span>{PAYMENT_METHOD_LABELS[pm]}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {/* Foreign transaction fee */}
            <label className="block space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>國外交易手續費 (%)（留空預設 1.5%）</span>
              <input
                type="number"
                step="0.1"
                aria-label="國外交易手續費 (%)"
                placeholder="1.5"
                value={foreignFeePercent}
                onChange={(e) => setForeignFeePercent(e.target.value)}
                className="min-h-9 w-40 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs font-normal tabular-nums text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>

            {/* Switchable Plans */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  切換方案
                </span>
                <button
                  type="button"
                  onClick={handleAddPlan}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  新增切換方案
                </button>
              </div>
              {switchablePlans.map((plan, idx) => (
                <div key={plan.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={`切換方案 ${idx + 1} 名稱`}
                    placeholder="例如：樂饗購"
                    value={plan.name}
                    onChange={(e) =>
                      setSwitchablePlans((prev) =>
                        prev.map((p) =>
                          p.id === plan.id ? { ...p, name: e.target.value } : p,
                        ),
                      )
                    }
                    className="min-h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    aria-label={`移除切換方案 ${idx + 1}`}
                    onClick={() =>
                      setSwitchablePlans((prev) =>
                        prev.filter((p) => p.id !== plan.id),
                      )
                    }
                    className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            {/* Card Qualifications */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  卡片資格
                </span>
                <button
                  type="button"
                  onClick={handleAddQualification}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  新增卡片資格
                </button>
              </div>
              {qualifications.map((qual, idx) => (
                <div key={qual.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={`卡片資格 ${idx + 1} 名稱`}
                    placeholder="例如：自動扣繳"
                    value={qual.label}
                    onChange={(e) =>
                      setQualifications((prev) =>
                        prev.map((q) =>
                          q.id === qual.id
                            ? { ...q, label: e.target.value }
                            : q,
                        ),
                      )
                    }
                    className="min-h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    aria-label={`移除卡片資格 ${idx + 1}`}
                    onClick={() => {
                      setQualifications((prev) =>
                        prev.filter((q) => q.id !== qual.id),
                      );
                      setBonusRules((prev) =>
                        prev.map((rule) =>
                          rule.requiredQualificationIds.includes(qual.id)
                            ? {
                                ...rule,
                                requiredQualificationIds:
                                  rule.requiredQualificationIds.filter(
                                    (id) => id !== qual.id,
                                  ),
                              }
                            : rule,
                        ),
                      );
                    }}
                    className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            {/* General Spend Exclusions */}
            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-slate-700 dark:text-slate-300">
                非一般消費排除（基本回饋排除類別）
              </legend>
              <div className="flex flex-wrap gap-2">
                {EXCLUSION_CATEGORY_OPTIONS.map((cat) => (
                  <label
                    key={cat}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <input
                      type="checkbox"
                      checked={excludedCategories.includes(cat)}
                      onChange={() => handleToggleExcludedCategory(cat)}
                      className="h-3.5 w-3.5 accent-emerald-600 dark:accent-emerald-400"
                    />
                    <span>{SPEND_CATEGORY_LABELS[cat]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          取消
        </button>
        <button
          type="submit"
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
