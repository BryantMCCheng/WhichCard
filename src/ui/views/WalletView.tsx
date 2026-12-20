import { Check, CreditCard, Search, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  searchCardCatalog,
  summarizeCardRuleValidity,
  type CardCatalog,
  type Clock,
} from '../../domain';

export interface WalletViewProps {
  catalog: CardCatalog;
  clock: Clock;
  walletCardIds: string[];
  onToggleCard: (cardId: string) => void;
  onLoadSampleWallet: () => void;
}

export function WalletView({
  catalog,
  clock,
  walletCardIds,
  onToggleCard,
  onLoadSampleWallet,
}: WalletViewProps) {
  const [query, setQuery] = useState('');

  const walletIdSet = useMemo(() => new Set(walletCardIds), [walletCardIds]);
  const ownedCount = useMemo(
    () => catalog.cards.filter((card) => walletIdSet.has(card.id)).length,
    [catalog.cards, walletIdSet],
  );

  const filteredCards = useMemo(
    () => searchCardCatalog(catalog, query),
    [catalog, query],
  );

  return (
    <section aria-label="我的卡包" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
            我的卡包
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            已持有 {ownedCount} / {catalog.cards.length} 張卡片目錄卡片，勾選變更自動保存於本機瀏覽器。
          </p>
        </div>

        {ownedCount === 0 && (
          <button
            type="button"
            onClick={onLoadSampleWallet}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            載入範例卡包
          </button>
        )}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="搜尋卡片目錄"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜尋卡片目錄（卡名或發卡行，例如：CUBE、台新、富邦）"
          className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-950 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400"
        />
        {query.length > 0 && (
          <button
            type="button"
            aria-label="清除搜尋條件"
            onClick={() => setQuery('')}
            className="absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {filteredCards.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          <p>找不到符合「{query}」的卡片。</p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            顯示全部卡片目錄
          </button>
        </div>
      ) : (
        <ul aria-label="卡片目錄列表" className="space-y-3">
          {filteredCards.map((card) => {
            const isOwned = walletIdSet.has(card.id);
            const validity = summarizeCardRuleValidity(card, clock);
            return (
              <li key={card.id}>
                <label
                  className={
                    isOwned
                      ? 'flex cursor-pointer items-start justify-between gap-4 rounded-2xl border-2 border-emerald-600 bg-white p-4 shadow-2xs transition dark:border-emerald-400 dark:bg-slate-900'
                      : 'flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-600'
                  }
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                      <input
                        type="checkbox"
                        checked={isOwned}
                        onChange={() => onToggleCard(card.id)}
                        aria-label={`${card.name}（${card.issuer}）`}
                        className="peer sr-only"
                      />
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-slate-300 bg-white text-transparent transition peer-checked:border-emerald-600 peer-checked:bg-emerald-600 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800 dark:peer-checked:border-emerald-400 dark:peer-checked:bg-emerald-400 dark:peer-checked:text-slate-950">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </span>

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {card.issuer}
                        </span>
                        <span
                          className={
                            isOwned
                              ? 'inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }
                        >
                          {isOwned ? '已加入卡包' : '未持有'}
                        </span>
                        {validity.hasExpiredRule && (
                          <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            部分規則已過期
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <CreditCard
                          className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
                          aria-hidden="true"
                        />
                        <span className="truncate text-base font-bold text-slate-950 dark:text-white">
                          {card.name}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          查核日期：
                          <span className="font-mono tabular-nums">
                            {card.verifiedAt}
                          </span>
                        </span>
                        <span>
                          規則效期：
                          <span className="font-mono tabular-nums">
                            {validity.summaryText}
                          </span>
                        </span>
                        <span>{card.rules.length} 條回饋規則</span>
                      </div>
                    </div>
                  </div>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
