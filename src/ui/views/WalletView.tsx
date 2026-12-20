import { CreditCard } from 'lucide-react';
import {
  resolveCardQualifications,
  type CardDefinition,
  type CardQualification,
} from '../../domain';

export interface WalletViewProps {
  cards: CardDefinition[];
  cardQualifications?: Record<string, string[]>;
  onToggleQualification?: (cardId: string, qualificationId: string) => void;
}

interface QualificationGroup {
  groupId: string;
  label: string;
  items: CardQualification[];
}

function partitionQualifications(qualifications: CardQualification[]): {
  groups: QualificationGroup[];
  toggles: CardQualification[];
} {
  const groups: QualificationGroup[] = [];
  const groupMap = new Map<string, QualificationGroup>();
  const toggles: CardQualification[] = [];

  for (const qual of qualifications) {
    if (!qual.group) {
      toggles.push(qual);
      continue;
    }
    let existing = groupMap.get(qual.group);
    if (!existing) {
      existing = {
        groupId: qual.group,
        label: qual.groupLabel ?? '卡片資格',
        items: [],
      };
      groupMap.set(qual.group, existing);
      groups.push(existing);
    }
    existing.items.push(qual);
  }

  return { groups, toggles };
}

export function WalletView({
  cards,
  cardQualifications,
  onToggleQualification,
}: WalletViewProps) {
  return (
    <section aria-label="我的卡包" className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
          我的卡包
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          目前使用範例卡包（共 {cards.length} 張卡片），可於下方設定各卡片的卡片資格（等級或任務狀態）。
        </p>
      </div>

      <ul aria-label="卡包卡片列表" className="space-y-3">
        {cards.map((card) => {
          const qualifications = card.qualifications ?? [];
          const activeSet = new Set(
            resolveCardQualifications(card, cardQualifications),
          );
          const { groups, toggles } = partitionQualifications(qualifications);

          return (
            <li
              key={card.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-4">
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
                  <div className="font-mono tabular-nums">
                    查核 {card.verifiedAt}
                  </div>
                </div>
              </div>

              {qualifications.length > 0 && (
                <div className="mt-3.5 space-y-3 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                    卡片資格
                  </div>

                  {groups.map((group) => (
                    <fieldset key={group.groupId} className="space-y-2">
                      <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {group.label}
                      </legend>
                      <div className="flex flex-wrap gap-2">
                        {group.items.map((qual) => {
                          const checked = activeSet.has(qual.id);
                          return (
                            <label
                              key={qual.id}
                              className={
                                checked
                                  ? 'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition dark:border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200'
                                  : 'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-slate-500'
                              }
                            >
                              <input
                                type="radio"
                                name={`${card.id}-${group.groupId}`}
                                value={qual.id}
                                checked={checked}
                                onChange={() =>
                                  onToggleQualification?.(card.id, qual.id)
                                }
                                className="h-4 w-4 accent-emerald-600 dark:accent-emerald-400"
                              />
                              <span>{qual.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))}

                  {toggles.length > 0 && (
                    <div className="space-y-2">
                      {toggles.map((qual) => {
                        const checked = activeSet.has(qual.id);
                        return (
                          <label
                            key={qual.id}
                            className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-slate-500"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                onToggleQualification?.(card.id, qual.id)
                              }
                              className="h-4 w-4 rounded accent-emerald-600 dark:accent-emerald-400"
                            />
                            <span>{qual.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
