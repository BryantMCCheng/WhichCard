import { Check, CreditCard, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  searchCardCatalog,
  summarizeCardRuleValidity,
  type CardCatalog,
  type Clock,
} from '../../domain';

export interface OnboardingViewProps {
  catalog: CardCatalog;
  clock: Clock;
  onCompleteSelection: (cardIds: string[]) => void;
  onLoadSampleWallet: () => void;
}

export function OnboardingView({
  catalog,
  clock,
  onCompleteSelection,
  onLoadSampleWallet,
}: OnboardingViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  const filteredCards = useMemo(
    () => searchCardCatalog(catalog, query),
    [catalog, query],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const handleToggle = (cardId: string) => {
    setSelectedIds((prev) =>
      prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [...prev, cardId],
    );
  };

  return (
    <section aria-label="首次卡包引導" className="space-y-6">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/70 dark:bg-emerald-950/30">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <h2 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              建立我的卡包
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              勾選你目前持有的信用卡即可立即比較各消費場景最佳刷卡組合。資料僅保存在本機瀏覽器，免註冊登入。
            </p>
          </div>
          <button
            type="button"
            onClick={onLoadSampleWallet}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            載入範例卡包
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            從卡片目錄勾選持有卡片
          </h3>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            已選擇 {selectedIds.length} 張卡片
          </span>
        </div>

        <input
          type="search"
          aria-label="搜尋卡片目錄"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜尋卡片名稱或發卡行（例如：CUBE、台新、富邦）"
          className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400"
        />

        {filteredCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            找不到符合「{query}」的卡片。
          </div>
        ) : (
          <ul aria-label="快速選卡目錄" className="space-y-2.5">
          {filteredCards.map((card) => {
            const isSelected = selectedSet.has(card.id);
            const validity = summarizeCardRuleValidity(card, clock);
            return (
              <li key={card.id}>
                <label
                  className={
                    isSelected
                      ? 'flex cursor-pointer items-start justify-between gap-3 rounded-2xl border-2 border-emerald-600 bg-white p-4 shadow-2xs transition dark:border-emerald-400 dark:bg-slate-900'
                      : 'flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-600'
                  }
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggle(card.id)}
                        aria-label={`${card.name}（${card.issuer}）`}
                        className="peer sr-only"
                      />
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-slate-300 bg-white text-transparent transition peer-checked:border-emerald-600 peer-checked:bg-emerald-600 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800 dark:peer-checked:border-emerald-400 dark:peer-checked:bg-emerald-400 dark:peer-checked:text-slate-950">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </span>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {card.issuer}
                        </span>
                        <span className="text-xs text-slate-400 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          查核 {card.verifiedAt}
                        </span>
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
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        規則效期：
                        <span className="font-mono tabular-nums">
                          {validity.summaryText}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span
                    className={
                      isSelected
                        ? 'shrink-0 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }
                  >
                    {isSelected ? '已勾選' : '加入卡包'}
                  </span>
                </label>
              </li>
            );
          })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        <button
          type="button"
          disabled={selectedIds.length === 0}
          onClick={() => onCompleteSelection(selectedIds)}
          className="min-h-12 w-full rounded-xl bg-slate-900 px-6 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
        >
          完成建立卡包（已選 {selectedIds.length} 張）
        </button>
      </div>
    </section>
  );
}
