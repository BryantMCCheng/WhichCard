import { CreditCard } from 'lucide-react';
import type { CardDefinition } from '../../domain';

export interface WalletViewProps {
  cards: CardDefinition[];
}

export function WalletView({ cards }: WalletViewProps) {
  return (
    <section aria-label="我的卡包" className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
          我的卡包
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          目前使用範例卡包（共 {cards.length} 張卡片）。後續版本將支援從卡片目錄勾選持有卡片、卡片資格與自訂規則覆寫。
        </p>
      </div>

      <ul aria-label="卡包卡片列表" className="space-y-3">
        {cards.map((card) => (
          <li
            key={card.id}
            className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-emerald-400">
                <CreditCard className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.issuer}
                </div>
                <div className="truncate text-base font-bold text-slate-950 dark:text-white">
                  {card.name}
                </div>
              </div>
            </div>
            <div className="shrink-0 text-right text-xs text-slate-500 dark:text-slate-400">
              <div>{card.rules.length} 條回饋規則</div>
              <div className="font-mono tabular-nums">查核 {card.verifiedAt}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
