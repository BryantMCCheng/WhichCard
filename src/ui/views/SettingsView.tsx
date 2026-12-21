import { Download, Monitor, Moon, RotateCcw, Sun, Upload } from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import {
  parseAndValidateBackup,
  type BackupPayload,
  type BackupPreviewSummary,
  type CurrencyValuationEntry,
} from '../../domain';
import type { ResolvedTheme, ThemePreference } from '../useTheme';

export interface SettingsViewProps {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onChangeTheme: (preference: ThemePreference) => void;
  valuationEntries: CurrencyValuationEntry[];
  onChangeCurrencyValuation: (currencyId: string, twdValue: number) => void;
  onResetCurrencyValuations: () => void;
  onExportBackup: () => void;
  onImportBackup: (backup: BackupPayload) => void;
}

interface PendingBackupImport {
  backup: BackupPayload;
  summary: BackupPreviewSummary;
  filename: string;
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('讀取檔案失敗'));
    reader.readAsText(file);
  });
}

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: 'system', label: '跟隨系統', Icon: Monitor },
  { value: 'light', label: '淺色', Icon: Sun },
  { value: 'dark', label: '深色', Icon: Moon },
];

function buildDraftMap(
  entries: CurrencyValuationEntry[],
): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const entry of entries) {
    drafts[entry.currency.id] = String(entry.twdValue);
  }
  return drafts;
}

export function SettingsView({
  themePreference,
  resolvedTheme,
  onChangeTheme,
  valuationEntries,
  onChangeCurrencyValuation,
  onResetCurrencyValuations,
  onExportBackup,
  onImportBackup,
}: SettingsViewProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    buildDraftMap(valuationEntries),
  );
  const [pendingImport, setPendingImport] =
    useState<PendingBackupImport | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const entry of valuationEntries) {
        const currentDraft = prev[entry.currency.id];
        const parsedDraft =
          currentDraft !== undefined && currentDraft.trim() !== ''
            ? Number(currentDraft)
            : NaN;
        if (
          currentDraft !== undefined &&
          Number.isFinite(parsedDraft) &&
          Math.abs(parsedDraft - entry.twdValue) < 1e-9
        ) {
          next[entry.currency.id] = currentDraft;
        } else {
          next[entry.currency.id] = String(entry.twdValue);
        }
      }
      return next;
    });
  }, [valuationEntries]);

  const hasCustomValuations = valuationEntries.some((entry) => entry.isCustom);

  const handleValuationInputChange = (currencyId: string, rawValue: string) => {
    setDrafts((prev) => ({ ...prev, [currencyId]: rawValue }));
    const trimmed = rawValue.trim();
    if (!trimmed) {
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onChangeCurrencyValuation(currencyId, parsed);
    }
  };

  const handleValuationInputBlur = (entry: CurrencyValuationEntry) => {
    const rawValue = drafts[entry.currency.id] ?? '';
    const trimmed = rawValue.trim();
    const parsed = trimmed === '' ? NaN : Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDrafts((prev) => ({
        ...prev,
        [entry.currency.id]: String(entry.twdValue),
      }));
    }
  };

  const handleResetAll = () => {
    onResetCurrencyValuations();
    const resetDrafts: Record<string, string> = {};
    for (const entry of valuationEntries) {
      resetDrafts[entry.currency.id] = String(entry.defaultTwdValue);
    }
    setDrafts(resetDrafts);
  };

  const handleExportClick = () => {
    setBackupError(null);
    setBackupNotice(null);
    onExportBackup();
  };

  const handleImportFileChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setBackupError(null);
    setBackupNotice(null);
    setPendingImport(null);

    try {
      const content = await readFileText(file);
      const parsed = parseAndValidateBackup(content);
      if (!parsed.ok) {
        setBackupError(parsed.error);
        return;
      }
      setPendingImport({
        backup: parsed.backup,
        summary: parsed.summary,
        filename: file.name,
      });
    } catch {
      setBackupError('無法讀取選擇的備份檔案，請確認檔案是否損毀。');
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) {
      return;
    }
    onImportBackup(pendingImport.backup);
    setPendingImport(null);
    setBackupError(null);
    setBackupNotice('備份已成功還原！卡包、規則覆寫、自訂卡片與點數估值已更新。');
  };

  const handleCancelImport = () => {
    setPendingImport(null);
  };

  return (
    <section aria-label="設定" className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
          設定
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          個人偏好與資料管理均保存在本機瀏覽器，支援離線使用。
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            外觀主題
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            目前：{resolvedTheme === 'dark' ? '深色模式' : '淺色模式'}
          </span>
        </div>

        <div
          role="group"
          aria-label="外觀主題選擇"
          className="grid grid-cols-3 gap-2"
        >
          {THEME_OPTIONS.map(({ value, label, Icon }) => {
            const isActive = themePreference === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={isActive}
                onClick={() => onChangeTheme(value)}
                className={
                  isActive
                    ? 'flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950'
                    : 'flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-slate-500'
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <section
        aria-label="點數估值表"
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              點數估值
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              設定各回饋幣別折合台幣比率（1 點／哩 = NT$），調整後將即時更新首頁折合等值回饋率與前三名排序。
            </p>
          </div>
          <button
            type="button"
            disabled={!hasCustomValuations}
            onClick={handleResetAll}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            重設為預設估值
          </button>
        </div>

        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {valuationEntries.map((entry) => {
            const { currency, defaultTwdValue, isCustom } = entry;
            const inputId = `valuation-${currency.id}`;
            return (
              <li
                key={currency.id}
                className="flex items-center justify-between gap-4 py-3 first:pt-1 last:pb-1"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label
                      htmlFor={inputId}
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {currency.name}
                    </label>
                    {isCustom && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        自訂
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    預設：1 {currency.unitLabel} = NT${defaultTwdValue}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    1 {currency.unitLabel} = NT$
                  </span>
                  <input
                    id={inputId}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    aria-label={`${currency.name}估值（NT$／${currency.unitLabel}）`}
                    value={drafts[currency.id] ?? String(entry.twdValue)}
                    onChange={(event) =>
                      handleValuationInputChange(currency.id, event.target.value)
                    }
                    onBlur={() => handleValuationInputBlur(entry)}
                    className="min-h-10 w-24 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-right font-mono text-sm font-semibold tabular-nums text-slate-950 transition focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-400"
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section
        aria-label="備份與還原"
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            備份與還原
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            匯出或還原本機資料的 JSON 備份檔，包含卡包持有卡片、卡片資格、規則覆寫、自訂卡片與點數估值設定。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportClick}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            匯出備份
          </button>

          <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-4 text-xs font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-100 focus-within:ring-2 focus-within:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>匯入備份</span>
            <input
              type="file"
              accept="application/json,.json"
              aria-label="匯入備份"
              onChange={handleImportFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {backupError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {backupError}
          </div>
        )}

        {backupNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            {backupNotice}
          </div>
        )}

        {pendingImport && (
          <div
            role="dialog"
            aria-label="確認匯入備份"
            className="space-y-3 rounded-xl border-2 border-amber-400 bg-amber-50/70 p-4 dark:border-amber-500/80 dark:bg-amber-950/30"
          >
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-slate-950 dark:text-white">
                確認匯入備份？
              </h4>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                確認後將以「{pendingImport.filename}」覆蓋目前本機的卡包、卡片資格、規則覆寫、自訂卡片與點數估值設定。
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-2 rounded-lg bg-white/80 p-3 text-xs dark:bg-slate-900/80">
              <div className="space-y-0.5">
                <dt className="text-slate-500 dark:text-slate-400">持有卡片數</dt>
                <dd className="font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                  {pendingImport.summary.ownedCardCount} 張
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="text-slate-500 dark:text-slate-400">自訂卡片數</dt>
                <dd className="font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                  {pendingImport.summary.customCardCount} 張
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="text-slate-500 dark:text-slate-400">規則覆寫數</dt>
                <dd className="font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                  {pendingImport.summary.ruleOverrideCount} 項
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="text-slate-500 dark:text-slate-400">自訂估值數</dt>
                <dd className="font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                  {pendingImport.summary.valuationOverrideCount} 項
                </dd>
              </div>
              <div className="space-y-0.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">含資格設定卡數</dt>
                <dd className="font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                  {pendingImport.summary.qualificationCardCount} 張
                </dd>
              </div>
              <div className="space-y-0.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">最愛／紀錄筆數</dt>
                <dd className="font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                  {pendingImport.summary.pinnedScenarioCount ?? 0} / {pendingImport.summary.searchHistoryCount ?? 0}
                </dd>
              </div>
              <div className="col-span-2 space-y-0.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">匯出時間</dt>
                <dd className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.exportedAt}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelImport}
                className="inline-flex min-h-9 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="inline-flex min-h-9 items-center justify-center rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
              >
                確認匯入
              </button>
            </div>
          </div>
        )}
      </section>
    </section>
  );
}
