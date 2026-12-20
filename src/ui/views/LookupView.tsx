import { AlertTriangle, ArrowLeftRight, Globe } from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
  type PaymentCombo,
  type SpendingScenario,
} from '../../domain';

export interface LookupViewProps {
  scenarios: SpendingScenario[];
  selectedScenarioId: string;
  onSelectScenario: (scenarioId: string) => void;
  topCombos: PaymentCombo[];
  walletCardCount: number;
}

function formatRatePercent(rate: number): string {
  return `${rate.toFixed(1)}%`;
}

export function LookupView({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  topCombos,
  walletCardCount,
}: LookupViewProps) {
  const activeScenario = scenarios.find((s) => s.id === selectedScenarioId);

  return (
    <section aria-label="查回饋" className="space-y-6">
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

      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            {activeScenario ? `${activeScenario.label}・最佳刷卡組合` : '最佳刷卡組合'}
          </h2>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            依折合等值回饋率排序
          </span>
        </div>

        {topCombos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            目前卡包尚無符合此消費場景的推薦刷卡組合。
          </div>
        ) : (
          <ol
            aria-label="推薦刷卡組合前三名"
            className="space-y-3"
          >
            {topCombos.map((combo, index) => {
              const rank = index + 1;
              const isTopPick = rank === 1;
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
                        {combo.switchablePlanName && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200">
                            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            需切換至『{combo.switchablePlanName}』方案
                          </span>
                        )}
                        {combo.foreignTransactionFee &&
                          (combo.foreignTransactionFee.waived ? (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:border-teal-700 dark:bg-teal-950/60 dark:text-teal-200">
                              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              國外交易免手續費
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200">
                              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              另收 {combo.foreignTransactionFee.ratePercent}% 國外交易手續費
                            </span>
                          ))}
                        {combo.hasExpiredRules && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            權益已過期／待確認
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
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
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
