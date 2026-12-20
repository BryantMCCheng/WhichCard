import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useState } from 'react';
import {
  PAYMENT_METHOD_LABELS,
  type CapPeriod,
  type PaymentCombo,
  type RuleBreakdown,
  type SpendingScenario,
} from '../../domain';

export interface LookupViewProps {
  scenarios: SpendingScenario[];
  selectedScenarioId: string;
  onSelectScenario: (scenarioId: string) => void;
  spendAmountInput: string;
  onChangeSpendAmountInput: (value: string) => void;
  evaluatedSpendAmount?: number;
  topCombos: PaymentCombo[];
  walletCardCount: number;
  unownedBestCombo?: PaymentCombo | null;
  onOpenWallet?: () => void;
  onLoadSampleWallet?: () => void;
}

const CAP_PERIOD_LABELS: Record<CapPeriod, string> = {
  per_transaction: '單筆',
  monthly: '每月',
  quarterly: '每季',
  yearly: '每年',
  campaign: '活動',
};

function formatRatePercent(rate: number): string {
  if (Math.abs(rate * 10 - Math.round(rate * 10)) < 1e-6) {
    return `${rate.toFixed(1)}%`;
  }
  return `${Number(rate.toFixed(2))}%`;
}

function formatTwdNumber(amount: number): string {
  const isWhole = Math.abs(amount - Math.round(amount)) < 1e-6;
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
}

function formatCapSummary(combo: PaymentCombo): string {
  const cappedRules = combo.ruleBreakdowns.filter((b) => b.rewardCap !== undefined);
  if (cappedRules.length === 0 || combo.spendCeilingTwd === null) {
    return '回饋上限：無上限';
  }
  if (cappedRules.length === 1) {
    const rule = cappedRules[0]!;
    const periodLabel = rule.rewardCap?.period
      ? CAP_PERIOD_LABELS[rule.rewardCap.period]
      : '';
    return `${periodLabel}上限 ${formatTwdNumber(rule.rewardCap!.amount)} ${rule.currencyUnitLabel} · 封頂金額 NT$${formatTwdNumber(rule.spendCeilingTwd!)}`;
  }
  return `多項回饋上限 · 最低封頂金額 NT$${formatTwdNumber(combo.spendCeilingTwd)}`;
}

function formatRuleLayerTag(breakdown: RuleBreakdown): string {
  if (breakdown.layer === 'base') {
    return breakdown.isOverflowFromReplace ? '基礎層（超額溢位）' : '基礎層';
  }
  return breakdown.bonusMode === 'replace'
    ? '加碼層・取代基礎'
    : '加碼層・額外疊加';
}

function formatRuleCapText(breakdown: RuleBreakdown): string {
  if (!breakdown.rewardCap || breakdown.spendCeilingTwd === null) {
    return '無上限';
  }
  const periodLabel = breakdown.rewardCap.period
    ? CAP_PERIOD_LABELS[breakdown.rewardCap.period]
    : '';
  return `${periodLabel}上限 ${formatTwdNumber(breakdown.rewardCap.amount)} ${breakdown.currencyUnitLabel} · 封頂金額 NT$${formatTwdNumber(breakdown.spendCeilingTwd)}`;
}

export function LookupView({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  spendAmountInput,
  onChangeSpendAmountInput,
  evaluatedSpendAmount,
  topCombos,
  walletCardCount,
  unownedBestCombo = null,
  onOpenWallet,
  onLoadSampleWallet,
}: LookupViewProps) {
  const [showUnownedBest, setShowUnownedBest] = useState(false);
  const activeScenario = scenarios.find((s) => s.id === selectedScenarioId);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

  const toggleCardExpanded = (cardId: string) => {
    setExpandedCards((prev) => ({
      ...prev,
      [cardId]: !prev[cardId],
    }));
  };

  const topOwnedRate = topCombos[0]?.effectiveReturnRate;
  const unownedRateDelta =
    unownedBestCombo && topOwnedRate !== undefined
      ? unownedBestCombo.effectiveReturnRate - topOwnedRate
      : null;

  return (
    <section aria-label="查回饋" className="space-y-6">
      <div className="space-y-4">
        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-slate-600 dark:text-slate-300">
              選擇消費場景
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              已比較卡包 {walletCardCount} 張卡
            </span>
          </div>

          <div
            role="group"
            aria-label="基本消費場景"
            className="flex flex-wrap gap-2"
          >
            {scenarios.map((scenario) => {
              const isSelected = scenario.id === selectedScenarioId;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectScenario(scenario.id)}
                  className={
                    isSelected
                      ? 'min-h-11 rounded-xl border border-slate-900 bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950'
                      : 'min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800'
                  }
                >
                  {scenario.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <label
              htmlFor="spend-amount-input"
              className="text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-300"
            >
              消費金額（選填）
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              輸入大額消費可自動試算回饋上限截斷與重排
            </span>
          </div>
          <div className="relative mt-2 flex items-center">
            <span className="pointer-events-none absolute left-3.5 font-mono text-sm font-semibold text-slate-500 dark:text-slate-400">
              NT$
            </span>
            <input
              id="spend-amount-input"
              type="text"
              inputMode="numeric"
              placeholder="例如 50000（不填則依帳面折合等值回饋率排序）"
              value={spendAmountInput}
              onChange={(event) => onChangeSpendAmountInput(event.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-10 pl-12 font-mono text-sm font-semibold text-slate-950 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400"
            />
            {spendAmountInput.length > 0 && (
              <button
                type="button"
                aria-label="清除消費金額"
                onClick={() => onChangeSpendAmountInput('')}
                className="absolute right-2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            {activeScenario ? `${activeScenario.label}・最佳刷卡組合` : '最佳刷卡組合'}
          </h2>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {evaluatedSpendAmount !== undefined
              ? `依 NT$${formatTwdNumber(evaluatedSpendAmount)} 預估回饋排序`
              : '依折合等值回饋率排序'}
          </span>
        </div>

        {topCombos.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <p>
              {walletCardCount === 0
                ? '目前我的卡包尚未加入任何卡片。'
                : '目前卡包尚無符合此消費場景的推薦刷卡組合。'}
            </p>
            {walletCardCount === 0 && (onOpenWallet || onLoadSampleWallet) && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {onOpenWallet && (
                  <button
                    type="button"
                    onClick={onOpenWallet}
                    className="min-h-10 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                  >
                    前往我的卡包
                  </button>
                )}
                {onLoadSampleWallet && (
                  <button
                    type="button"
                    onClick={onLoadSampleWallet}
                    className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    載入範例卡包
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <ol
            aria-label="推薦刷卡組合前三名"
            className="space-y-3"
          >
            {topCombos.map((combo, index) => {
              const rank = index + 1;
              const isTopPick = rank === 1;
              const hasCappedRule = combo.ruleBreakdowns.some((b) => b.isCapped);
              const hasOverflow = combo.ruleBreakdowns.some(
                (b) => b.isOverflowFromReplace,
              );
              const minSpendReminderRules =
                evaluatedSpendAmount === undefined
                  ? combo.ruleBreakdowns.filter(
                      (b) => b.minSpendTwd !== undefined,
                    )
                  : [];
              const isExpanded = Boolean(expandedCards[combo.cardId]);
              const detailPanelId = `combo-detail-${combo.cardId}`;

              return (
                <li
                  key={`${combo.cardId}-${combo.paymentMethod}`}
                  className={
                    isTopPick
                      ? 'rounded-2xl border-2 border-emerald-600 bg-white p-4 shadow-sm dark:border-emerald-400 dark:bg-slate-900'
                      : 'rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900'
                  }
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={
                            isTopPick
                              ? 'inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-emerald-600 px-1.5 text-xs font-bold text-white dark:bg-emerald-400 dark:text-slate-950'
                              : 'inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-100 px-1.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }
                        >
                          #{rank}
                        </span>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {combo.issuer}
                        </span>
                      </div>

                      <h3 className="truncate text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                        {combo.cardName}
                      </h3>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                          {PAYMENT_METHOD_LABELS[combo.paymentMethod]}
                        </span>
                        <span className="inline-flex items-center rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                          {combo.currencyName}
                        </span>
                        {hasCappedRule && (
                          <span className="inline-flex items-center rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-300">
                            {hasOverflow ? '已達上限・超額溢位基礎層' : '已達回饋上限'}
                          </span>
                        )}
                      </div>

                      <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {formatCapSummary(combo)}
                      </p>

                      {minSpendReminderRules.length > 0 && (
                        <div className="space-y-1 pt-0.5">
                          {minSpendReminderRules.map((rule) => (
                            <p
                              key={rule.ruleId}
                              className="inline-flex items-center rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                            >
                              門檻提醒：{rule.label}需單筆低消 NT$
                              {formatTwdNumber(rule.minSpendTwd!)}
                            </p>
                          ))}
                        </div>
                      )}

                      {combo.unmetMinSpendRules.length > 0 && (
                        <div className="space-y-1 pt-0.5">
                          {combo.unmetMinSpendRules.map((unmet) => (
                            <p
                              key={unmet.ruleId}
                              className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                            >
                              未達「{unmet.label}」單筆低消 NT$
                              {formatTwdNumber(unmet.minSpendTwd)}（差 NT$
                              {formatTwdNumber(unmet.shortfallTwd)}），未計入此加碼
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      {combo.estimatedRewardTwd !== undefined ? (
                        <>
                          <div
                            className={
                              isTopPick
                                ? 'font-mono text-2xl font-extrabold tracking-tight tabular-nums text-emerald-700 sm:text-3xl dark:text-emerald-400'
                                : 'font-mono text-xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-2xl dark:text-slate-100'
                            }
                          >
                            NT${formatTwdNumber(combo.estimatedRewardTwd)}
                          </div>
                          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                            實得 {formatRatePercent(combo.effectiveReturnRate)}
                            {combo.effectiveReturnRate !== combo.headlineReturnRate && (
                              <span className="ml-1 font-normal text-slate-500 dark:text-slate-400">
                                （原 {formatRatePercent(combo.headlineReturnRate)}）
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            預估台幣回饋
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            className={
                              isTopPick
                                ? 'font-mono text-3xl font-extrabold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400'
                                : 'font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100'
                            }
                          >
                            {formatRatePercent(combo.effectiveReturnRate)}
                          </div>
                          <div className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                            折合等值回饋率
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={detailPanelId}
                      onClick={() => toggleCardExpanded(combo.cardId)}
                      className="flex min-h-9 w-full items-center justify-between rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                    >
                      <span>
                        {isExpanded
                          ? '收合明細'
                          : combo.otherPaymentMethods.length > 0
                            ? `展開明細・另有 ${combo.otherPaymentMethods.length} 種支付方式`
                            : '展開明細・查看規則拆解'}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                    </button>

                    {isExpanded && (
                      <div
                        id={detailPanelId}
                        className="mt-3 space-y-4 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/70"
                      >
                        <div className="space-y-2">
                          <h4 className="text-xs font-bold tracking-wide text-slate-700 dark:text-slate-300">
                            回饋規則拆解
                          </h4>
                          {combo.ruleBreakdowns.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              目前無適用之回饋規則。
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {combo.ruleBreakdowns.map((rule) => (
                                <div
                                  key={`${rule.ruleId}-${rule.isOverflowFromReplace ? 'overflow' : 'main'}`}
                                  className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                          {formatRuleLayerTag(rule)}
                                        </span>
                                        <span className="font-semibold text-slate-900 dark:text-white">
                                          {rule.label}
                                        </span>
                                        {rule.isCapped && (
                                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-300">
                                            已達上限
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                        {formatRuleCapText(rule)}
                                        {rule.minSpendTwd !== undefined &&
                                          ` · 單筆低消 NT$${formatTwdNumber(rule.minSpendTwd)}`}
                                      </p>
                                      {rule.estimatedRewardTwd !== undefined && (
                                        <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                                          適用消費 NT$
                                          {formatTwdNumber(rule.appliedSpendTwd ?? 0)}
                                          {' → '}預估 NT$
                                          {formatTwdNumber(rule.estimatedRewardTwd)}
                                        </p>
                                      )}
                                    </div>
                                    <div className="shrink-0 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                                      {rule.layer === 'bonus' &&
                                      rule.bonusMode === 'additive'
                                        ? '+'
                                        : ''}
                                      {formatRatePercent(rule.ratePercent)}
                                      {rule.effectiveRatePercent !==
                                        rule.ratePercent && (
                                        <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                          折合{' '}
                                          {formatRatePercent(
                                            rule.effectiveRatePercent,
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-xs font-bold tracking-wide text-slate-700 dark:text-slate-300">
                            同卡其他支付方式
                          </h4>
                          {combo.otherPaymentMethods.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              此消費場景無其他可用支付方式。
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {combo.otherPaymentMethods.map((alt) => (
                                <div
                                  key={alt.paymentMethod}
                                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-slate-900 dark:text-white">
                                        {PAYMENT_METHOD_LABELS[alt.paymentMethod]}
                                      </span>
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {alt.currencyName}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {alt.spendCeilingTwd !== null
                                        ? `封頂金額 NT$${formatTwdNumber(alt.spendCeilingTwd)}`
                                        : '無上限'}
                                    </p>
                                  </div>
                                  <div className="shrink-0 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                    {alt.estimatedRewardTwd !== undefined ? (
                                      <>
                                        <div>
                                          NT${formatTwdNumber(alt.estimatedRewardTwd)}
                                        </div>
                                        <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                          {formatRatePercent(alt.effectiveReturnRate)}
                                        </div>
                                      </>
                                    ) : (
                                      formatRatePercent(alt.effectiveReturnRate)
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <button
          type="button"
          role="switch"
          aria-checked={showUnownedBest}
          onClick={() => setShowUnownedBest((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800/80"
        >
          <span>也看看未持有卡片的目錄最佳解</span>
          <span
            aria-hidden="true"
            className={
              showUnownedBest
                ? 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-emerald-600 transition dark:bg-emerald-400'
                : 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300 transition dark:bg-slate-700'
            }
          >
            <span
              className={
                showUnownedBest
                  ? 'inline-block h-4 w-4 translate-x-6 rounded-full bg-white shadow-xs transition dark:bg-slate-950'
                  : 'inline-block h-4 w-4 translate-x-1 rounded-full bg-white shadow-xs transition dark:bg-slate-200'
              }
            />
          </span>
        </button>

        {showUnownedBest && (
          <section
            aria-label="未持有卡片目錄最佳解"
            className="rounded-2xl border border-dashed border-slate-300 bg-slate-100/70 p-4 dark:border-slate-700 dark:bg-slate-900/60"
          >
            {unownedBestCombo ? (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      未持有・目錄最佳解
                    </span>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {unownedBestCombo.issuer}
                    </span>
                    {unownedRateDelta !== null && unownedRateDelta > 0 && (
                      <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        高於卡包第 1 名 +{unownedRateDelta.toFixed(1)}%
                      </span>
                    )}
                  </div>

                  <h3 className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {unownedBestCombo.cardName}
                  </h3>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="inline-flex items-center rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs dark:bg-slate-800 dark:text-slate-200">
                      {PAYMENT_METHOD_LABELS[unownedBestCombo.paymentMethod]}
                    </span>
                    <span className="inline-flex items-center rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                      {unownedBestCombo.currencyName}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-800 dark:text-slate-200">
                    {formatRatePercent(unownedBestCombo.effectiveReturnRate)}
                  </div>
                  <div className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                    折合等值回饋率
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-center text-xs text-slate-600 dark:text-slate-400">
                卡片目錄中目前沒有其他未持有卡片適用於此消費場景。
              </p>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
