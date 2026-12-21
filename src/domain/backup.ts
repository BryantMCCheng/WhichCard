import {
  loadCustomCards,
  loadRuleOverrides,
  saveCustomCards,
  saveRuleOverrides,
  validateCardDefinition,
} from './customCards';
import {
  loadPinnedScenarios,
  loadSearchHistory,
  savePinnedScenarios,
  saveSearchHistory,
  type PinnedScenarioEntry,
  type SearchHistoryEntry,
} from './lookupHistory';
import {
  loadCardQualifications,
  saveCardQualifications,
} from './qualifications';
import type {
  CardDefinition,
  Clock,
  RuleOverride,
  RuleOverrideMap,
  StorageAdapter,
  WalletState,
} from './types';
import {
  loadCurrencyValuations,
  saveCurrencyValuations,
} from './valuations';
import {
  deduplicateCardIds,
  loadWalletState,
  saveWalletState,
} from './walletState';

export const BACKUP_FORMAT_VERSION = 1;

export interface BackupPayload {
  version: typeof BACKUP_FORMAT_VERSION;
  exportedAt: string;
  wallet: {
    cardIds: string[];
    initialized: boolean;
  };
  cardQualifications: Record<string, string[]>;
  ruleOverrides: RuleOverrideMap;
  customCards: CardDefinition[];
  valuations: Record<string, number>;
  pinnedScenarios?: PinnedScenarioEntry[];
  searchHistory?: SearchHistoryEntry[];
}

export interface BackupPreviewSummary {
  version: number;
  exportedAt: string;
  ownedCardCount: number;
  qualificationCardCount: number;
  customCardCount: number;
  ruleOverrideCount: number;
  valuationOverrideCount: number;
  pinnedScenarioCount?: number;
  searchHistoryCount?: number;
}

export type BackupParseResult =
  | {
      ok: true;
      backup: BackupPayload;
      summary: BackupPreviewSummary;
    }
  | {
      ok: false;
      error: string;
    };

export interface AppliedBackupState {
  walletState: WalletState;
  cardQualifications: Record<string, string[]>;
  ruleOverrides: RuleOverrideMap;
  customCards: CardDefinition[];
  valuations: Record<string, number>;
  pinnedScenarios: PinnedScenarioEntry[];
  searchHistory: SearchHistoryEntry[];
}

export function createBackupPayload(
  storage: StorageAdapter,
  clock?: Clock,
): BackupPayload {
  const walletState = loadWalletState(storage);
  const exportedAt = (clock ? clock.now() : new Date()).toISOString();

  return {
    version: BACKUP_FORMAT_VERSION,
    exportedAt,
    wallet: {
      cardIds: [...walletState.wallet.cardIds],
      initialized: walletState.isInitialized,
    },
    cardQualifications: loadCardQualifications(storage),
    ruleOverrides: loadRuleOverrides(storage),
    customCards: loadCustomCards(storage),
    valuations: loadCurrencyValuations(storage),
    pinnedScenarios: loadPinnedScenarios(storage),
    searchHistory: loadSearchHistory(storage),
  };
}

export function serializeBackup(backup: BackupPayload): string {
  return JSON.stringify(backup, null, 2);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateBackupCard(
  value: unknown,
  contextLabel: string,
): { ok: true; card: CardDefinition } | { ok: false; error: string } {
  if (!isPlainObject(value)) {
    return { ok: false, error: `${contextLabel}格式錯誤：必須為物件` };
  }
  if (typeof value.id !== 'string' || value.id.trim().length === 0) {
    return { ok: false, error: `${contextLabel}格式錯誤：缺少有效的卡片 ID` };
  }
  if (typeof value.name !== 'string') {
    return { ok: false, error: `${contextLabel}格式錯誤：卡名必須為文字` };
  }
  if (typeof value.issuer !== 'string') {
    return { ok: false, error: `${contextLabel}格式錯誤：發卡銀行必須為文字` };
  }
  if (typeof value.verifiedAt !== 'string') {
    return { ok: false, error: `${contextLabel}格式錯誤：查核日期必須為文字` };
  }
  if (
    !Array.isArray(value.supportedPaymentMethods) ||
    !value.supportedPaymentMethods.every((m) => typeof m === 'string')
  ) {
    return {
      ok: false,
      error: `${contextLabel}格式錯誤：支援支付方式必須為字串陣列`,
    };
  }
  if (!Array.isArray(value.rules)) {
    return {
      ok: false,
      error: `${contextLabel}格式錯誤：回饋規則必須為陣列`,
    };
  }
  for (let i = 0; i < value.rules.length; i += 1) {
    const rule = value.rules[i];
    if (!isPlainObject(rule)) {
      return {
        ok: false,
        error: `${contextLabel}的第 ${i + 1} 條回饋規則格式錯誤`,
      };
    }
    if (
      typeof rule.id !== 'string' ||
      typeof rule.label !== 'string' ||
      (rule.layer !== 'base' && rule.layer !== 'bonus') ||
      typeof rule.currencyId !== 'string'
    ) {
      return {
        ok: false,
        error: `${contextLabel}的第 ${i + 1} 條回饋規則缺少必要欄位`,
      };
    }
  }

  const card = value as unknown as CardDefinition;
  const validation = validateCardDefinition(card);
  if (!validation.valid) {
    return {
      ok: false,
      error: `${contextLabel}內容無效：${validation.errors.join('；')}`,
    };
  }
  return { ok: true, card };
}

export function parseAndValidateBackup(jsonString: string): BackupParseResult {
  if (typeof jsonString !== 'string' || jsonString.trim().length === 0) {
    return { ok: false, error: '備份檔案內容為空，無法解析 JSON' };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(jsonString);
  } catch {
    return { ok: false, error: '備份檔案不是有效的 JSON 格式' };
  }

  if (!isPlainObject(raw)) {
    return { ok: false, error: '備份檔案格式錯誤：最外層必須為 JSON 物件' };
  }

  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version)) {
    return { ok: false, error: '備份檔案缺少有效的格式版本號' };
  }
  if (raw.version !== BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      error: `不支援的備份檔案版本（目前僅支援版本 ${BACKUP_FORMAT_VERSION}，檔案版本為 ${raw.version}）`,
    };
  }

  if (
    typeof raw.exportedAt !== 'string' ||
    raw.exportedAt.trim().length === 0 ||
    Number.isNaN(Date.parse(raw.exportedAt))
  ) {
    return { ok: false, error: '備份檔案缺少有效的匯出時間' };
  }

  if (!isPlainObject(raw.wallet)) {
    return { ok: false, error: '備份檔案缺少有效的卡包資料' };
  }
  if (
    !Array.isArray(raw.wallet.cardIds) ||
    !raw.wallet.cardIds.every((id) => typeof id === 'string' && id.length > 0)
  ) {
    return { ok: false, error: '備份檔案的卡包卡片清單格式錯誤' };
  }
  if (typeof raw.wallet.initialized !== 'boolean') {
    return { ok: false, error: '備份檔案的卡包初始化狀態格式錯誤' };
  }

  const cardIds = deduplicateCardIds(raw.wallet.cardIds);

  if (!isPlainObject(raw.cardQualifications)) {
    return { ok: false, error: '備份檔案的卡片資格資料格式錯誤' };
  }
  const cardQualifications: Record<string, string[]> = {};
  for (const [cardId, qualIds] of Object.entries(raw.cardQualifications)) {
    if (
      !Array.isArray(qualIds) ||
      !qualIds.every((id): id is string => typeof id === 'string')
    ) {
      return {
        ok: false,
        error: `備份檔案的卡片資格資料格式錯誤（${cardId}）`,
      };
    }
    cardQualifications[cardId] = [...qualIds];
  }

  if (!isPlainObject(raw.valuations)) {
    return { ok: false, error: '備份檔案的點數估值資料格式錯誤' };
  }
  const valuations: Record<string, number> = {};
  for (const [currencyId, value] of Object.entries(raw.valuations)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return {
        ok: false,
        error: `備份檔案的點數估值「${currencyId}」必須為非負數值`,
      };
    }
    valuations[currencyId] = value;
  }

  if (!Array.isArray(raw.customCards)) {
    return { ok: false, error: '備份檔案的自訂卡片資料格式錯誤' };
  }
  const customCards: CardDefinition[] = [];
  for (let i = 0; i < raw.customCards.length; i += 1) {
    const validated = validateBackupCard(
      raw.customCards[i],
      `第 ${i + 1} 張自訂卡片`,
    );
    if (!validated.ok) {
      return validated;
    }
    customCards.push(validated.card);
  }

  if (!isPlainObject(raw.ruleOverrides)) {
    return { ok: false, error: '備份檔案的規則覆寫資料格式錯誤' };
  }
  const ruleOverrides: RuleOverrideMap = {};
  for (const [cardId, entry] of Object.entries(raw.ruleOverrides)) {
    if (!isPlainObject(entry)) {
      return {
        ok: false,
        error: `備份檔案的規則覆寫（${cardId}）格式錯誤`,
      };
    }
    if (typeof entry.cardId !== 'string' || entry.cardId !== cardId) {
      return {
        ok: false,
        error: `備份檔案的規則覆寫（${cardId}）ID 不一致`,
      };
    }
    if (
      typeof entry.baseCatalogVersion !== 'number' ||
      !Number.isFinite(entry.baseCatalogVersion) ||
      typeof entry.baseCardVersion !== 'number' ||
      !Number.isFinite(entry.baseCardVersion) ||
      typeof entry.updatedAt !== 'string'
    ) {
      return {
        ok: false,
        error: `備份檔案的規則覆寫（${cardId}）版本中繼資料格式錯誤`,
      };
    }
    const validated = validateBackupCard(entry.card, `規則覆寫（${cardId}）`);
    if (!validated.ok) {
      return validated;
    }
    ruleOverrides[cardId] = {
      cardId: entry.cardId,
      baseCatalogVersion: entry.baseCatalogVersion,
      baseCardVersion: entry.baseCardVersion,
      updatedAt: entry.updatedAt,
      card: validated.card,
    } satisfies RuleOverride;
  }

  const pinnedScenarios: PinnedScenarioEntry[] = [];
  if (raw.pinnedScenarios !== undefined) {
    if (!Array.isArray(raw.pinnedScenarios)) {
      return { ok: false, error: '備份檔案的釘選場景資料格式錯誤' };
    }
    for (const item of raw.pinnedScenarios) {
      if (
        !isPlainObject(item) ||
        typeof item.scenarioId !== 'string' ||
        typeof item.label !== 'string'
      ) {
        return { ok: false, error: '備份檔案的釘選場景項目格式錯誤' };
      }
      pinnedScenarios.push({
        scenarioId: item.scenarioId,
        ...(typeof item.merchantId === 'string' && item.merchantId.trim()
          ? { merchantId: item.merchantId }
          : {}),
        label: item.label,
        pinnedAt: typeof item.pinnedAt === 'string' ? item.pinnedAt : '',
      });
    }
  }

  const searchHistory: SearchHistoryEntry[] = [];
  if (raw.searchHistory !== undefined) {
    if (!Array.isArray(raw.searchHistory)) {
      return { ok: false, error: '備份檔案的查詢紀錄資料格式錯誤' };
    }
    for (const item of raw.searchHistory) {
      if (
        !isPlainObject(item) ||
        typeof item.scenarioId !== 'string' ||
        typeof item.label !== 'string'
      ) {
        return { ok: false, error: '備份檔案的查詢紀錄項目格式錯誤' };
      }
      searchHistory.push({
        scenarioId: item.scenarioId,
        ...(typeof item.merchantId === 'string' && item.merchantId.trim()
          ? { merchantId: item.merchantId }
          : {}),
        label: item.label,
        searchedAt: typeof item.searchedAt === 'string' ? item.searchedAt : '',
      });
    }
  }

  const backup: BackupPayload = {
    version: BACKUP_FORMAT_VERSION,
    exportedAt: raw.exportedAt,
    wallet: {
      cardIds,
      initialized: raw.wallet.initialized,
    },
    cardQualifications,
    ruleOverrides,
    customCards,
    valuations,
    ...(raw.pinnedScenarios !== undefined ? { pinnedScenarios } : {}),
    ...(raw.searchHistory !== undefined ? { searchHistory } : {}),
  };

  return {
    ok: true,
    backup,
    summary: {
      version: backup.version,
      exportedAt: backup.exportedAt,
      ownedCardCount: backup.wallet.cardIds.length,
      qualificationCardCount: Object.keys(backup.cardQualifications).length,
      customCardCount: backup.customCards.length,
      ruleOverrideCount: Object.keys(backup.ruleOverrides).length,
      valuationOverrideCount: Object.keys(backup.valuations).length,
      pinnedScenarioCount: pinnedScenarios.length,
      searchHistoryCount: searchHistory.length,
    },
  };
}

export function applyBackup(
  storage: StorageAdapter,
  backup: BackupPayload,
): AppliedBackupState {
  const walletState: WalletState = {
    wallet: { cardIds: [...backup.wallet.cardIds] },
    isInitialized: backup.wallet.initialized,
  };
  const cardQualifications: Record<string, string[]> = {};
  for (const [cardId, ids] of Object.entries(backup.cardQualifications)) {
    cardQualifications[cardId] = [...ids];
  }
  const ruleOverrides: RuleOverrideMap = { ...backup.ruleOverrides };
  const customCards: CardDefinition[] = [...backup.customCards];
  const valuations: Record<string, number> = { ...backup.valuations };
  const pinnedScenarios: PinnedScenarioEntry[] = [
    ...(backup.pinnedScenarios ?? []),
  ];
  const searchHistory: SearchHistoryEntry[] = [...(backup.searchHistory ?? [])];

  saveWalletState(storage, walletState);
  saveCardQualifications(storage, cardQualifications);
  saveRuleOverrides(storage, ruleOverrides);
  saveCustomCards(storage, customCards);
  saveCurrencyValuations(storage, valuations);
  savePinnedScenarios(storage, pinnedScenarios);
  saveSearchHistory(storage, searchHistory);

  return {
    walletState,
    cardQualifications,
    ruleOverrides,
    customCards,
    valuations,
    pinnedScenarios,
    searchHistory,
  };
}
