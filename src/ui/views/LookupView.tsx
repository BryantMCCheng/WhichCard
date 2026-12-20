import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  Globe,
  Search,
  Store,
  Tag,
  X,
} from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  PAYMENT_METHOD_LABELS,
  SPEND_CATEGORY_LABELS,
  getChannelPaymentMethods,
  searchScenarios,
  type CardCatalog,
  type GeneralSpendExclusion,
  type MerchantPaymentAcceptance,
  type PaymentCombo,
  type PaymentMethod,
  type SpendingScenario,
} from '../../domain';

export interface LookupViewProps {
  catalog: CardCatalog;
  quickShortcuts: SpendingScenario[];
  activeScenario?: SpendingScenario;
  onSelectScenario: (scenario: SpendingScenario) => void;
  paymentMethodFilter: PaymentMethod | null;
  onSelectPaymentMethodFilter: (method: PaymentMethod | null) => void;
  topCombos: PaymentCombo[];
  paymentAcceptance?: MerchantPaymentAcceptance;
  generalSpendExclusion?: GeneralSpendExclusion;
  walletCardCount: number;
  unownedBestCombo?: PaymentCombo | null;
  onOpenWallet?: () => void;
  onLoadSampleWallet?: () => void;
}

function formatRatePercent(rate: number): string {
  return `${rate.toFixed(1)}%`;
}

function ComboStatusBadges({ combo }: { combo: PaymentCombo }) {
  return (
    <>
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
      {combo.generalSpendExcluded && (
        <span className="inline-flex items-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          非一般消費排除
        </span>
      )}
    </>
  );
}

function formatScenarioMeta(scenario: SpendingScenario): string {
  const regionLabel = scenario.region === 'foreign' ? '海外' : '國內';
  const channelLabel = scenario.channel === 'online' ? '線上' : '實體';
  const categoryLabel = SPEND_CATEGORY_LABELS[scenario.category];
  return `${categoryLabel}・${regionLabel}${channelLabel}`;
}

export function LookupView({
  catalog,
  quickShortcuts,
  activeScenario,
  onSelectScenario,
  paymentMethodFilter,
  onSelectPaymentMethodFilter,
  topCombos,
  paymentAcceptance,
  generalSpendExclusion,
  walletCardCount,
  unownedBestCombo = null,
  onOpenWallet,
  onLoadSampleWallet,
}: LookupViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showUnownedBest, setShowUnownedBest] = useState(false);

  const searchResult = useMemo(
    () => searchScenarios(searchQuery, catalog),
    [searchQuery, catalog],
  );
  const isSearching = searchQuery.trim().length > 0;

  const channelPaymentMethods = useMemo(
    () =>
      activeScenario
        ? getChannelPaymentMethods(activeScenario.channel)
        : getChannelPaymentMethods('in_person'),
    [activeScenario],
  );

  const handleChooseScenario = (scenario: SpendingScenario) => {
    onSelectScenario(scenario);
    setSearchQuery('');
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      const target =
        searchResult.matches[0]?.scenario ?? searchResult.fallbackScenarios[0];
      if (target) {
        event.preventDefault();
        handleChooseScenario(target);
      }
    } else if (event.key === 'Escape') {
      setSearchQuery('');
    }
  };

  const isFilteredMethodUnsupportedByMerchant = Boolean(
    paymentMethodFilter &&
      paymentAcceptance?.acceptedPaymentMethods &&
      !paymentAcceptance.acceptedPaymentMethods.includes(paymentMethodFilter),
  );

  const emptyStateMessage = (() => {
    if (walletCardCount === 0) {
      return '目前我的卡包尚未加入任何卡片。';
    }
    if (isFilteredMethodUnsupportedByMerchant && paymentMethodFilter) {
      return `${activeScenario?.label ?? '此商家'}不支援「${PAYMENT_METHOD_LABELS[paymentMethodFilter]}」（商家收款限制）。`;
    }
    if (paymentAcceptance?.note) {
      return `目前卡包內無符合「${activeScenario?.label ?? '此商家'}」商家收款限制之刷卡組合。${paymentAcceptance.note}`;
    }
    if (paymentMethodFilter) {
      return `目前卡包內無支援「${PAYMENT_METHOD_LABELS[paymentMethodFilter]}」的推薦刷卡組合。`;
    }
    return '目前卡包尚無符合此消費場景的推薦刷卡組合。';
  })();

  const topOwnedRate = topCombos[0]?.effectiveReturnRate;
  const unownedRateDelta =
    unownedBestCombo && topOwnedRate !== undefined
      ? unownedBestCombo.effectiveReturnRate - topOwnedRate
      : null;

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

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="搜尋消費場景或精選商家"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="輸入商家或消費場景，如 711、小七、px、jp、星巴克…"
            className="min-h-12 w-full rounded-2xl border border-slate-300 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-950 placeholder:text-slate-400 shadow-2xs transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20"
          />
          {isSearching && (
            <button
              type="button"
              aria-label="清除搜尋"
              onClick={() => setSearchQuery('')}
              className="absolute top-1/2 right-2.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {isSearching && searchResult.matches.length > 0 && (
          <ul
            aria-label="搜尋建議"
            className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900"
          >
            {searchResult.matches.slice(0, 8).map((match) => (
              <li key={match.scenario.id}>
                <button
                  type="button"
                  onClick={() => handleChooseScenario(match.scenario)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/80"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {match.kind === 'merchant' ? (
                        <Store className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                        {match.scenario.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {formatScenarioMeta(match.scenario)}
                        {match.matchedAlias ? ` · 別名「${match.matchedAlias}」` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {match.kind === 'merchant' ? '精選商家' : '消費類別'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {isSearching && searchResult.matches.length === 0 && (
          <section
            aria-label="未收錄商家分類回退"
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <p className="text-sm text-slate-700 dark:text-slate-200">
              尚未收錄「
              <span className="font-semibold text-slate-950 dark:text-white">
                {searchResult.query}
              </span>
              」為精選商家，一鍵改查對應消費場景：
            </p>
            <div className="flex flex-wrap gap-2">
              {searchResult.fallbackScenarios.map((scenario, idx) => (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => handleChooseScenario(scenario)}
                  className={
                    idx === 0
                      ? 'min-h-11 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/70'
                      : 'min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 transition hover:border-slate-400 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-slate-500'
                  }
                >
                  {scenario.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {!isSearching && (
          <div
            role="group"
            aria-label="高頻消費場景捷徑"
            className="flex flex-wrap gap-2"
          >
            {quickShortcuts.map((scenario) => {
              const isSelected = scenario.id === activeScenario?.id;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleChooseScenario(scenario)}
                  className={
                    isSelected
                      ? 'min-h-11 rounded-xl border border-slate-900 bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950'
                      : 'min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800'
                  }
                >
                  {scenario.shortcutLabel ?? scenario.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                {activeScenario
                  ? `${activeScenario.label}・最佳刷卡組合`
                  : '最佳刷卡組合'}
              </h2>
              {activeScenario && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {formatScenarioMeta(activeScenario)}
                </p>
              )}
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              依折合等值回饋率排序
            </span>
          </div>

          <div
            role="group"
            aria-label="支付方式篩選"
            className="flex flex-wrap gap-1.5"
          >
            <button
              type="button"
              aria-pressed={paymentMethodFilter === null}
              onClick={() => onSelectPaymentMethodFilter(null)}
              className={
                paymentMethodFilter === null
                  ? 'min-h-9 rounded-full border border-emerald-700 bg-emerald-700 px-3.5 py-1 text-xs font-semibold text-white transition dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950'
                  : 'min-h-9 rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-500'
              }
            >
              全部
            </button>
            {channelPaymentMethods.map((method) => {
              const isSelected = paymentMethodFilter === method;
              const isUnsupported = Boolean(
                paymentAcceptance?.acceptedPaymentMethods &&
                  !paymentAcceptance.acceptedPaymentMethods.includes(method),
              );
              return (
                <button
                  key={method}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectPaymentMethodFilter(method)}
                  className={
                    isSelected
                      ? 'min-h-9 rounded-full border border-emerald-700 bg-emerald-700 px-3.5 py-1 text-xs font-semibold text-white transition dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950'
                      : isUnsupported
                        ? 'min-h-9 rounded-full border border-dashed border-slate-300 bg-slate-50 px-3.5 py-1 text-xs font-medium text-slate-400 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-500'
                        : 'min-h-9 rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-500'
                  }
                >
                  {PAYMENT_METHOD_LABELS[method]}
                </button>
              );
            })}
          </div>
        </div>

        {(paymentAcceptance?.note || generalSpendExclusion) && (
          <div className="space-y-2">
            {paymentAcceptance?.note && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <Ban
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold">商家收款限制：</strong>
                  {paymentAcceptance.note}
                </span>
              </div>
            )}
            {generalSpendExclusion && (
              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold">非一般消費排除：</strong>
                  {generalSpendExclusion.reason ??
                    '未具專屬加碼之卡片將排除一般消費基本回饋。'}
                </span>
              </div>
            )}
          </div>
        )}

        {topCombos.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <p>{emptyStateMessage}</p>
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
          <ol aria-label="推薦刷卡組合前三名" className="space-y-3">
            {topCombos.map((combo, index) => {
              const rank = index + 1;
              const isTopPick = rank === 1 && !combo.generalSpendExcluded;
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
                        <ComboStatusBadges combo={combo} />
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div
                        className={
                          combo.generalSpendExcluded
                            ? 'font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-400 dark:text-slate-500'
                            : isTopPick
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
                    <ComboStatusBadges combo={unownedBestCombo} />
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
