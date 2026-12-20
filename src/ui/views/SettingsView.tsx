import { Monitor, Moon, Sun } from 'lucide-react';
import type { ResolvedTheme, ThemePreference } from '../useTheme';

export interface SettingsViewProps {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onChangeTheme: (preference: ThemePreference) => void;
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

export function SettingsView({
  themePreference,
  resolvedTheme,
  onChangeTheme,
}: SettingsViewProps) {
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

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          點數估值與資料備份
        </h3>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          各回饋幣別之點數估值表與 JSON 備份匯出／匯入功能將於後續版本開放。
        </p>
      </div>
    </section>
  );
}
