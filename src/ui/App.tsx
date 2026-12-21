import { Moon, Search, Settings, Sun, Wallet as WalletIcon } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { SAMPLE_WALLET, SEED_CARD_CATALOG } from '../data';
import {
  applyBackup,
  createBackupPayload,
  deleteCustomCard,
  evaluateRewards,
  getChannelPaymentMethods,
  getQuickShortcuts,
  listCurrencyValuations,
  loadCardQualifications,
  loadCurrencyValuations,
  loadCustomCards,
  loadPinnedScenarios,
  loadRuleOverrides,
  loadSearchHistory,
  loadWalletState,
  merchantToScenario,
  recordSearchHistory,
  resetRuleOverride,
  resolveCardQualifications,
  resolveCurrencyValuations,
  resolveEffectiveCatalog,
  resolveSampleWallet,
  saveCardQualifications,
  saveCurrencyValuations,
  saveCustomCards,
  savePinnedScenarios,
  saveRuleOverrides,
  saveSearchHistory,
  saveWalletState,
  serializeBackup,
  setCurrencyValuation,
  toggleCardInWallet,
  toggleCardQualification,
  togglePinnedScenario,
  upsertCustomCard,
  upsertRuleOverride,
  type BackupPayload,
  type CardCatalog,
  type CardDefinition,
  type Clock,
  type PaymentMethod,
  type PinnedScenarioEntry,
  type RuleOverrideMap,
  type SearchHistoryEntry,
  type SpendingScenario,
  type StorageAdapter,
  type Wallet,
  type WalletState,
} from '../domain';
import { createBrowserStorage, createSystemClock } from './adapters';
import { useHashView, type AppView } from './useHashView';
import { useTheme } from './useTheme';
import { LookupView } from './views/LookupView';
import { OnboardingView } from './views/OnboardingView';
import { SettingsView } from './views/SettingsView';
import { WalletView } from './views/WalletView';

export interface AppProps {
  storage?: StorageAdapter;
  clock?: Clock;
  catalog?: CardCatalog;
}

const NAV_ITEMS: ReadonlyArray<{
  view: AppView;
  label: string;
  Icon: typeof Search;
}> = [
  { view: 'lookup', label: '查回饋', Icon: Search },
  { view: 'wallet', label: '我的卡包', Icon: WalletIcon },
  { view: 'settings', label: '設定', Icon: Settings },
];

export function App({
  storage: providedStorage,
  clock: providedClock,
  catalog: providedCatalog,
}: AppProps) {
  const storage = useMemo(
    () => providedStorage ?? createBrowserStorage(),
    [providedStorage],
  );
  const clock = useMemo(
    () => providedClock ?? createSystemClock(),
    [providedClock],
  );
  const builtInCatalog = providedCatalog ?? SEED_CARD_CATALOG;

  const [activeView, setActiveView] = useHashView();
  const {
    preference: themePreference,
    resolvedTheme,
    setPreference: setThemePreference,
    toggleLightDark,
  } = useTheme(storage);

  const [walletState, setWalletState] = useState<WalletState>(() =>
    loadWalletState(storage),
  );

  const [cardQualifications, setCardQualifications] = useState<
    Record<string, string[]>
  >(() => loadCardQualifications(storage));

  const [customCards, setCustomCards] = useState<CardDefinition[]>(() =>
    loadCustomCards(storage),
  );

  const [ruleOverrides, setRuleOverrides] = useState<RuleOverrideMap>(() =>
    loadRuleOverrides(storage),
  );

  const [pinnedScenarios, setPinnedScenarios] = useState<PinnedScenarioEntry[]>(
    () => loadPinnedScenarios(storage),
  );

  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>(() =>
    loadSearchHistory(storage),
  );

  const { catalog, cardStatuses } = useMemo(
    () => resolveEffectiveCatalog(builtInCatalog, customCards, ruleOverrides),
    [builtInCatalog, customCards, ruleOverrides],
  );

  const [currencyValuationOverrides, setCurrencyValuationOverrides] = useState<
    Record<string, number>
  >(() => loadCurrencyValuations(storage));

  const valuationEntries = useMemo(
    () => listCurrencyValuations(catalog, currencyValuationOverrides),
    [catalog, currencyValuationOverrides],
  );

  const resolvedValuations = useMemo(
    () => resolveCurrencyValuations(catalog, currencyValuationOverrides),
    [catalog, currencyValuationOverrides],
  );

  const handleChangeCurrencyValuation = useCallback(
    (currencyId: string, twdValue: number) => {
      const defaultTwdValue = valuationEntries.find(
        (entry) => entry.currency.id === currencyId,
      )?.defaultTwdValue;
      setCurrencyValuationOverrides((prev) => {
        const next = setCurrencyValuation(
          prev,
          currencyId,
          twdValue,
          defaultTwdValue,
        );
        saveCurrencyValuations(storage, next);
        return next;
      });
    },
    [storage, valuationEntries],
  );

  const handleResetCurrencyValuations = useCallback(() => {
    setCurrencyValuationOverrides({});
    saveCurrencyValuations(storage, {});
  }, [storage]);

  const handleExportBackup = useCallback(() => {
    const payload = createBackupPayload(storage, clock);
    const json = serializeBackup(payload);
    const filename = `whichcard-backup-${payload.exportedAt.slice(0, 10)}.json`;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, [clock, storage]);

  const handleImportBackup = useCallback(
    (backup: BackupPayload) => {
      const applied = applyBackup(storage, backup);
      setWalletState(applied.walletState);
      setCardQualifications(applied.cardQualifications);
      setRuleOverrides(applied.ruleOverrides);
      setCustomCards(applied.customCards);
      setCurrencyValuationOverrides(applied.valuations);
      setPinnedScenarios(applied.pinnedScenarios);
      setSearchHistory(applied.searchHistory);
    },
    [storage],
  );
  const persistWalletState = useCallback(
    (nextState: WalletState) => {
      setWalletState(nextState);
      saveWalletState(storage, nextState);
    },
    [storage],
  );

  const handleCompleteOnboarding = useCallback(
    (cardIds: string[]) => {
      persistWalletState({
        wallet: { cardIds },
        isInitialized: true,
      });
    },
    [persistWalletState],
  );

  const handleLoadSampleWallet = useCallback(() => {
    const sampleWallet = resolveSampleWallet(catalog, SAMPLE_WALLET.cardIds);
    persistWalletState({
      wallet: sampleWallet,
      isInitialized: true,
    });
  }, [catalog, persistWalletState]);

  const handleToggleWalletCard = useCallback(
    (cardId: string) => {
      const nextWallet = toggleCardInWallet(walletState.wallet, cardId);
      persistWalletState({
        wallet: nextWallet,
        isInitialized: true,
      });
    },
    [persistWalletState, walletState.wallet],
  );

  const handleToggleQualification = useCallback(
    (cardId: string, qualificationId: string) => {
      const card = catalog.cards.find((c) => c.id === cardId);
      if (!card) {
        return;
      }
      setCardQualifications((prev) => {
        const currentSelected = resolveCardQualifications(card, prev);
        const nextForCard = toggleCardQualification(
          card,
          currentSelected,
          qualificationId,
        );
        const next = { ...prev, [cardId]: nextForCard };
        saveCardQualifications(storage, next);
        return next;
      });
    },
    [catalog.cards, storage],
  );

  const handleSaveCustomCard = useCallback(
    (card: CardDefinition) => {
      const isNew = !customCards.some((existing) => existing.id === card.id);
      const nextCustomCards = upsertCustomCard(customCards, card);
      setCustomCards(nextCustomCards);
      saveCustomCards(storage, nextCustomCards);

      if (isNew && !walletState.wallet.cardIds.includes(card.id)) {
        persistWalletState({
          wallet: {
            cardIds: [...walletState.wallet.cardIds, card.id],
          },
          isInitialized: true,
        });
      }
    },
    [customCards, persistWalletState, storage, walletState.wallet.cardIds],
  );

  const handleDeleteCustomCard = useCallback(
    (cardId: string) => {
      const nextCustomCards = deleteCustomCard(customCards, cardId);
      setCustomCards(nextCustomCards);
      saveCustomCards(storage, nextCustomCards);

      if (walletState.wallet.cardIds.includes(cardId)) {
        persistWalletState({
          wallet: {
            cardIds: walletState.wallet.cardIds.filter((id) => id !== cardId),
          },
          isInitialized: walletState.isInitialized,
        });
      }

      if (Object.prototype.hasOwnProperty.call(cardQualifications, cardId)) {
        const nextQualifications = { ...cardQualifications };
        delete nextQualifications[cardId];
        setCardQualifications(nextQualifications);
        saveCardQualifications(storage, nextQualifications);
      }
    },
    [
      cardQualifications,
      customCards,
      persistWalletState,
      storage,
      walletState.isInitialized,
      walletState.wallet.cardIds,
    ],
  );

  const handleSaveRuleOverride = useCallback(
    (cardId: string, overriddenCard: CardDefinition) => {
      const builtInCard = builtInCatalog.cards.find((c) => c.id === cardId);
      if (!builtInCard) {
        return;
      }
      const nextOverrides = upsertRuleOverride(
        ruleOverrides,
        builtInCard,
        builtInCatalog.version,
        overriddenCard,
        clock,
      );
      setRuleOverrides(nextOverrides);
      saveRuleOverrides(storage, nextOverrides);
    },
    [builtInCatalog.cards, builtInCatalog.version, clock, ruleOverrides, storage],
  );

  const handleResetRuleOverride = useCallback(
    (cardId: string) => {
      const nextOverrides = resetRuleOverride(ruleOverrides, cardId);
      setRuleOverrides(nextOverrides);
      saveRuleOverrides(storage, nextOverrides);
    },
    [ruleOverrides, storage],
  );

  const wallet: Wallet = useMemo(
    () => ({
      cardIds: walletState.wallet.cardIds,
      cardQualifications,
    }),
    [walletState.wallet.cardIds, cardQualifications],
  );

  const ownedCatalogCardCount = useMemo(() => {
    const walletSet = new Set(wallet.cardIds);
    return catalog.cards.filter((card) => walletSet.has(card.id)).length;
  }, [catalog.cards, wallet.cardIds]);

  const quickShortcuts = useMemo(
    () => getQuickShortcuts(catalog),
    [catalog],
  );
  const [spendAmountInput, setSpendAmountInput] = useState<string>('');

  const parsedSpendAmount = useMemo(() => {
    const cleaned = spendAmountInput.replace(/,/g, '').trim();
    if (!cleaned) return undefined;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }, [spendAmountInput]);

  const [selectedScenario, setSelectedScenario] = useState<
    SpendingScenario | undefined
  >(() => catalog.scenarios[0] ?? quickShortcuts[0]);

  const [paymentMethodFilter, setPaymentMethodFilter] =
    useState<PaymentMethod | null>(null);

  const handleSelectScenario = (scenario: SpendingScenario) => {
    setSelectedScenario(scenario);
    setSearchHistory((prev) => {
      const next = recordSearchHistory(prev, scenario, clock);
      saveSearchHistory(storage, next);
      return next;
    });
    if (
      paymentMethodFilter &&
      !getChannelPaymentMethods(scenario.channel).includes(paymentMethodFilter)
    ) {
      setPaymentMethodFilter(null);
    }
  };

  const handleTogglePinScenario = useCallback(
    (scenario: SpendingScenario) => {
      setPinnedScenarios((prev) => {
        const next = togglePinnedScenario(prev, scenario, clock);
        savePinnedScenarios(storage, next);
        return next;
      });
    },
    [clock, storage],
  );

  const handleClearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    saveSearchHistory(storage, []);
  }, [storage]);

  const activeScenario = useMemo(() => {
    if (!selectedScenario) {
      return catalog.scenarios[0] ?? quickShortcuts[0];
    }
    if (selectedScenario.merchantId) {
      const updatedMerchant = catalog.merchants?.find(
        (m) => m.id === selectedScenario.merchantId,
      );
      if (updatedMerchant) {
        return merchantToScenario(updatedMerchant);
      }
    }
    return (
      catalog.scenarios.find((s) => s.id === selectedScenario.id) ??
      selectedScenario
    );
  }, [catalog.merchants, catalog.scenarios, quickShortcuts, selectedScenario]);

  const evaluation = useMemo(() => {
    if (!activeScenario) {
      return null;
    }
    return evaluateRewards({
      scenario: activeScenario,
      catalog,
      wallet,
      clock,
      valuations: resolvedValuations,
      spendAmount: parsedSpendAmount,
      paymentMethodFilter,
    });
  }, [
    activeScenario,
    catalog,
    wallet,
    clock,
    resolvedValuations,
    parsedSpendAmount,
    paymentMethodFilter,
  ]);

  return (
    <div
      data-theme={resolvedTheme}
      className="min-h-screen bg-slate-50 text-slate-950 antialiased dark:bg-slate-950 dark:text-slate-50"
    >
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-sm font-black text-emerald-400 dark:bg-emerald-400 dark:text-slate-950">
              W
            </span>
            <div>
              <h1 className="text-base font-extrabold leading-none tracking-tight text-slate-950 dark:text-white">
                WhichCard
              </h1>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                台灣信用卡回饋快查
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label={`切換深淺主題（目前：${resolvedTheme === 'dark' ? '深色' : '淺色'}）`}
            onClick={toggleLightDark}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 transition hover:border-slate-400 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <nav
        aria-label="主導覽"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:static md:border-t-0 md:border-b md:bg-white md:pb-0 dark:border-slate-800 dark:bg-slate-950/95 md:dark:bg-slate-950"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-3 md:flex md:gap-2 md:px-4 md:py-2">
          {NAV_ITEMS.map(({ view, label, Icon }) => {
            const isCurrent = activeView === view;
            return (
              <button
                key={view}
                type="button"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => setActiveView(view)}
                className={
                  isCurrent
                    ? 'flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-bold text-emerald-700 transition md:min-h-10 md:flex-row md:gap-2 md:rounded-xl md:bg-slate-900 md:px-4 md:text-sm md:text-white dark:text-emerald-400 md:dark:bg-emerald-500 md:dark:text-slate-950'
                    : 'flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium text-slate-600 transition hover:text-slate-950 md:min-h-10 md:flex-row md:gap-2 md:rounded-xl md:px-4 md:text-sm md:hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white md:dark:hover:bg-slate-900'
                }
              >
                <Icon className="h-5 w-5 md:h-4 md:w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <main className="mx-auto max-w-3xl px-4 pt-5 pb-24 md:pb-10">
        {activeView === 'lookup' && !walletState.isInitialized && (
          <OnboardingView
            catalog={catalog}
            clock={clock}
            onCompleteSelection={handleCompleteOnboarding}
            onLoadSampleWallet={handleLoadSampleWallet}
          />
        )}
        {activeView === 'lookup' && walletState.isInitialized && (
          <LookupView
            catalog={catalog}
            quickShortcuts={quickShortcuts}
            activeScenario={activeScenario}
            onSelectScenario={handleSelectScenario}
            pinnedScenarios={pinnedScenarios}
            onTogglePinScenario={handleTogglePinScenario}
            searchHistory={searchHistory}
            onClearSearchHistory={handleClearSearchHistory}
            spendAmountInput={spendAmountInput}
            onChangeSpendAmountInput={setSpendAmountInput}
            evaluatedSpendAmount={evaluation?.spendAmount}
            paymentMethodFilter={paymentMethodFilter}
            onSelectPaymentMethodFilter={setPaymentMethodFilter}
            topCombos={evaluation?.topCombos ?? []}
            paymentAcceptance={evaluation?.paymentAcceptance}
            generalSpendExclusion={evaluation?.generalSpendExclusion}
            walletCardCount={ownedCatalogCardCount}
            unownedBestCombo={evaluation?.unownedBestCombo ?? null}
            onOpenWallet={() => setActiveView('wallet')}
            onLoadSampleWallet={handleLoadSampleWallet}
          />
        )}
        {activeView === 'wallet' && (
          <WalletView
            catalog={catalog}
            clock={clock}
            walletCardIds={wallet.cardIds}
            onToggleCard={handleToggleWalletCard}
            onLoadSampleWallet={handleLoadSampleWallet}
            cardQualifications={cardQualifications}
            onToggleQualification={handleToggleQualification}
            cardStatuses={cardStatuses}
            onSaveCustomCard={handleSaveCustomCard}
            onDeleteCustomCard={handleDeleteCustomCard}
            onSaveRuleOverride={handleSaveRuleOverride}
            onResetRuleOverride={handleResetRuleOverride}
          />
        )}
        {activeView === 'settings' && (
          <SettingsView
            themePreference={themePreference}
            resolvedTheme={resolvedTheme}
            onChangeTheme={setThemePreference}
            valuationEntries={valuationEntries}
            onChangeCurrencyValuation={handleChangeCurrencyValuation}
            onResetCurrencyValuations={handleResetCurrencyValuations}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}
      </main>
    </div>
  );
}
