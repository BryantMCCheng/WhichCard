import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_WALLET, SEED_CARD_CATALOG } from '../data';
import {
  createFixedClock,
  createMemoryStorage,
  loadRuleOverrides,
  saveWalletState,
  type CardCatalog,
} from '../domain';
import { App } from './App';

function createPrepopulatedStorage(cardIds: string[]) {
  const storage = createMemoryStorage();
  saveWalletState(storage, {
    wallet: { cardIds },
    isInitialized: true,
  });
  return storage;
}

function stubSystemColorScheme(prefersDark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? prefersDark : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('Top-level App UI Seam', () => {
  beforeEach(() => {
    window.location.hash = '';
    document.documentElement.classList.remove('dark');
    stubSystemColorScheme(false);
  });

  it('opens on lookup view with pre-populated wallet and shows ranked Top 3 payment combos when selecting spending scenarios', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createPrepopulatedStorage(SAMPLE_WALLET.cardIds)}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
      />,
    );

    // Clicking '國內餐飲' computes and displays Top 3 payment combos
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));

    const resultList = screen.getByRole('list', { name: '推薦刷卡組合前三名' });
    const items = within(resultList).getAllByRole('listitem');
    expect(items).toHaveLength(3);

    expect(items[0]).toHaveTextContent('永豐 SPORT 卡');
    expect(items[0]).toHaveTextContent('Apple Pay');
    expect(items[0]).toHaveTextContent('5.0%');
    expect(items[0]).toHaveTextContent('豐點');

    expect(items[1]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(items[1]).toHaveTextContent('實體刷卡');
    expect(items[1]).toHaveTextContent('3.0%');
    expect(items[1]).toHaveTextContent('小樹點');

    expect(items[2]).toHaveTextContent('玉山 U Bear 信用卡');
    expect(items[2]).toHaveTextContent('LINE Pay');
    expect(items[2]).toHaveTextContent('3.0%');
    expect(items[2]).toHaveTextContent('刷卡金');

    // Switching to '網購消費' updates the Top 3 ranking
    await user.click(screen.getByRole('button', { name: '網購消費' }));
    const onlineItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(onlineItems[0]).toHaveTextContent('永豐 SPORT 卡');
    expect(onlineItems[0]).toHaveTextContent('Apple Pay');
    expect(onlineItems[0]).toHaveTextContent('5.0%');
    expect(onlineItems[0]).toHaveTextContent('豐點');
    expect(onlineItems[1]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(onlineItems[1]).toHaveTextContent('線上刷卡');
    expect(onlineItems[1]).toHaveTextContent('3.0%');
  });

  it('navigates between Lookup, Wallet, and Settings views using hash URLs and restores view on remount', async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    // Navigate to Wallet view
    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '我的卡包' }));
    expect(window.location.hash).toBe('#/wallet');
    expect(
      screen.getByRole('heading', { name: '我的卡包' }),
    ).toBeInTheDocument();
    expect(screen.getByText('國泰世華 CUBE 卡')).toBeInTheDocument();

    // Navigate to Settings view
    await user.click(within(primaryNav).getByRole('button', { name: '設定' }));
    expect(window.location.hash).toBe('#/settings');
    expect(screen.getByRole('heading', { name: '設定' })).toBeInTheDocument();

    // Simulate page refresh on #/wallet hash URL
    unmount();
    window.location.hash = '#/wallet';
    render(<App storage={storage} clock={clock} />);
    expect(
      screen.getByRole('heading', { name: '我的卡包' }),
    ).toBeInTheDocument();
  });

  it('defaults theme to system color scheme and persists manual Light/Dark selection via StorageAdapter', async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    // System prefers dark -> default 'system' resolves to dark
    stubSystemColorScheme(true);
    const { unmount } = render(<App storage={storage} clock={clock} />);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Switch manually to Light mode in Settings
    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '設定' }));
    await user.click(screen.getByRole('button', { name: '淺色' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Remounting with same storage preserves Light mode despite system dark preference
    unmount();
    render(<App storage={storage} clock={clock} />);
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Switch to Dark mode in Settings
    await user.click(screen.getByRole('button', { name: '深色' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Header quick toggle switches dark -> light
    await user.click(screen.getByRole('button', { name: /切換深淺主題/ }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('uses an injected custom CardCatalog through the top-level App seam', async () => {
    const user = userEvent.setup();
    const customCatalog: CardCatalog = {
      version: 2,
      updatedAt: '2026-07-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'miles', name: '航空哩程', defaultTwdValue: 0.5, unitLabel: '哩' },
      ],
      scenarios: [
        {
          id: 'custom_travel',
          label: '海外旅遊測試',
          category: 'travel',
          region: 'foreign',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'custom-miles',
          name: '自訂哩程卡',
          issuer: '測試銀行 A',
          version: 2,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'cm-1',
              label: '海外哩程',
              layer: 'base',
              ratePercent: 10,
              currencyId: 'miles',
            },
          ],
        },
        {
          id: 'custom-cash',
          name: '自訂現金卡',
          issuer: '測試銀行 B',
          version: 2,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card', 'apple_pay'],
          rules: [
            {
              id: 'cc-1',
              label: '海外刷卡金',
              layer: 'base',
              ratePercent: 4.5,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    render(
      <App
        storage={createPrepopulatedStorage(['custom-miles', 'custom-cash'])}
        clock={createFixedClock('2026-07-10T08:00:00Z')}
        catalog={customCatalog}
      />,
    );

    await user.click(screen.getByRole('button', { name: '海外旅遊測試' }));
    const items = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');

    expect(items).toHaveLength(2);
    // 10% * 0.5 = 5.0% beats 4.5%
    expect(items[0]).toHaveTextContent('自訂哩程卡');
    expect(items[0]).toHaveTextContent('5.0%');
    expect(items[0]).toHaveTextContent('航空哩程');
    expect(items[1]).toHaveTextContent('自訂現金卡');
    expect(items[1]).toHaveTextContent('4.5%');
    expect(items[1]).toHaveTextContent('刷卡金');
  });

  it('re-ranks Top 3 with independent cap truncation and base overflow when user enters optional spend amount', async () => {
    const user = userEvent.setup();
    const capCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [
        {
          id: 'domestic_dining',
          label: '國內餐飲',
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'additive-capped',
          name: '高趴低封頂疊加卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'ac-base',
              label: '一般基本 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'ac-bonus',
              label: '餐飲加碼 +4%',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 4,
              currencyId: 'cashback',
              rewardCap: { amount: 200, period: 'monthly' },
            },
          ],
        },
        {
          id: 'replace-capped',
          name: '高趴低封頂取代卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'rc-base',
              label: '一般基本 0.5%',
              layer: 'base',
              ratePercent: 0.5,
              currencyId: 'cashback',
            },
            {
              id: 'rc-bonus',
              label: '餐飲取代 5%',
              layer: 'bonus',
              bonusMode: 'replace',
              ratePercent: 5,
              currencyId: 'cashback',
              rewardCap: { amount: 300, period: 'monthly' },
            },
          ],
        },
        {
          id: 'unlimited-mid',
          name: '無上限 2% 卡',
          issuer: '銀行 C',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'um-base',
              label: '一般無上限 2%',
              layer: 'base',
              ratePercent: 2,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    render(
      <App
        storage={createPrepopulatedStorage([
          'additive-capped',
          'replace-capped',
          'unlimited-mid',
        ])}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
        catalog={capCatalog}
      />,
    );

    // Without spend amount: capped 5% cards rank ahead of unlimited 2% card, showing spend ceiling / unlimited
    const initialItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(initialItems).toHaveLength(3);
    expect(initialItems[0]).toHaveTextContent('高趴低封頂取代卡');
    expect(initialItems[0]).toHaveTextContent('5.0%');
    expect(initialItems[0]).toHaveTextContent('6,000');
    expect(initialItems[1]).toHaveTextContent('高趴低封頂疊加卡');
    expect(initialItems[1]).toHaveTextContent('5.0%');
    expect(initialItems[1]).toHaveTextContent('5,000');
    expect(initialItems[2]).toHaveTextContent('無上限 2% 卡');
    expect(initialItems[2]).toHaveTextContent('無上限');

    // Entering 50000 re-ranks Top 3 by actual TWD reward: NT$1,000 > NT$700 > NT$520
    const amountInput = screen.getByLabelText(/消費金額/);
    await user.type(amountInput, '50000');

    const rankedAt50k = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(rankedAt50k[0]).toHaveTextContent('無上限 2% 卡');
    expect(rankedAt50k[0]).toHaveTextContent('NT$1,000');
    expect(rankedAt50k[1]).toHaveTextContent('高趴低封頂疊加卡');
    expect(rankedAt50k[1]).toHaveTextContent('NT$700');
    expect(rankedAt50k[1]).toHaveTextContent('1.4%');
    expect(rankedAt50k[2]).toHaveTextContent('高趴低封頂取代卡');
    expect(rankedAt50k[2]).toHaveTextContent('NT$520');
    expect(rankedAt50k[2]).toHaveTextContent('1.04%');

    // Clearing the spend amount restores headline return rate ranking
    await user.clear(amountInput);
    const restoredItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(restoredItems[0]).toHaveTextContent('高趴低封頂取代卡');
    expect(restoredItems[0]).toHaveTextContent('5.0%');
  });

  it('shows min-spend reminder when amount is blank and explains excluded bonus when spend is below threshold', async () => {
    const user = userEvent.setup();
    const minSpendCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [
        {
          id: 'domestic_dining',
          label: '國內餐飲',
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'min-spend-card',
          name: '滿額加碼卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'ms-base',
              label: '一般基本 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
            },
            {
              id: 'ms-bonus',
              label: '滿千餐飲加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 4,
              currencyId: 'cashback',
              minSpendTwd: 1000,
            },
          ],
        },
        {
          id: 'steady-card',
          name: '無門檻 3% 卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'st-base',
              label: '一般 3%',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    render(
      <App
        storage={createPrepopulatedStorage(['min-spend-card', 'steady-card'])}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
        catalog={minSpendCatalog}
      />,
    );

    // Without spend amount: shows min-spend reminder condition on #1 card
    const initialItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(initialItems[0]).toHaveTextContent('滿額加碼卡');
    expect(initialItems[0]).toHaveTextContent('5.0%');
    expect(initialItems[0]).toHaveTextContent('單筆低消 NT$1,000');

    // Entering 500 (< 1000): bonus excluded, steady-card overtakes to #1, unmet reason shown on #2
    const amountInput = screen.getByLabelText(/消費金額/);
    await user.type(amountInput, '500');

    const belowItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(belowItems[0]).toHaveTextContent('無門檻 3% 卡');
    expect(belowItems[0]).toHaveTextContent('NT$15');
    expect(belowItems[1]).toHaveTextContent('滿額加碼卡');
    expect(belowItems[1]).toHaveTextContent('NT$5');
    expect(belowItems[1]).toHaveTextContent('未達');
    expect(belowItems[1]).toHaveTextContent('滿千餐飲加碼');
    expect(belowItems[1]).toHaveTextContent('NT$1,000');
    expect(belowItems[1]).toHaveTextContent('差 NT$500');

    // Entering 1000 (meets threshold): bonus applies again, unmet message disappears
    await user.clear(amountInput);
    await user.type(amountInput, '1000');

    const atThresholdItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(atThresholdItems[0]).toHaveTextContent('滿額加碼卡');
    expect(atThresholdItems[0]).toHaveTextContent('NT$50');
    expect(atThresholdItems[0]).not.toHaveTextContent('未達');
  });

  it('deduplicates Top 3 to one slot per card and expands rule breakdowns and other payment methods on click', async () => {
    const user = userEvent.setup();
    const expandCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'miles', name: '航空哩程', defaultTwdValue: 0.4, unitLabel: '哩' },
      ],
      scenarios: [
        {
          id: 'domestic_dining',
          label: '國內餐飲',
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
        {
          id: 'foreign_in_person',
          label: '海外實體消費',
          category: 'general',
          region: 'foreign',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'multi-pay-card',
          name: '多支付神卡',
          issuer: '銀行 S',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card', 'line_pay', 'jkopay'],
          rules: [
            {
              id: 'mp-base',
              label: '一般基本 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
            {
              id: 'mp-line',
              label: 'LINE Pay 餐飲加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 3,
              currencyId: 'cashback',
              regions: ['domestic'],
              paymentMethods: ['line_pay'],
              rewardCap: { amount: 300, period: 'monthly' },
            },
            {
              id: 'mp-jko',
              label: '街口無上限加碼',
              layer: 'bonus',
              bonusMode: 'additive',
              ratePercent: 1.5,
              currencyId: 'cashback',
              regions: ['domestic'],
              paymentMethods: ['jkopay'],
            },
            // Foreign tie-break scenario: 3% unlimited, requires switch, miles
            {
              id: 'mp-foreign',
              label: '海外哩程',
              layer: 'base',
              ratePercent: 7.5,
              currencyId: 'miles',
              regions: ['foreign'],
              switchablePlanId: 'travel-plan',
            },
          ],
        },
        {
          id: 'card-two',
          name: '穩健二號卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 1.5,
          rules: [
            {
              id: 'c2-dom',
              label: '國內 1.5%',
              layer: 'base',
              ratePercent: 1.5,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
            // Foreign tie-break: 3% capped 10k, no switch
            {
              id: 'c2-foreign',
              label: '海外 3% 免切換',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'cashback',
              regions: ['foreign'],
              rewardCap: { amount: 300, period: 'monthly' },
            },
          ],
        },
        {
          id: 'card-three',
          name: '備用三號卡',
          issuer: '銀行 C',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          foreignTransactionFeePercent: 0,
          rules: [
            {
              id: 'c3-dom',
              label: '國內 1.2%',
              layer: 'base',
              ratePercent: 1.2,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
            // Foreign tie-break: 3% capped 10k, requires switch, cashback, 0% FTF (loses to c2 because switchable)
            {
              id: 'c3-foreign',
              label: '海外 3% 需切換免手續費',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'cashback',
              regions: ['foreign'],
              switchablePlanId: 'foreign-plan',
              rewardCap: { amount: 300, period: 'monthly' },
            },
          ],
        },
      ],
    };

    render(
      <App
        storage={createPrepopulatedStorage([
          'multi-pay-card',
          'card-two',
          'card-three',
        ])}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
        catalog={expandCatalog}
      />,
    );

    const list = screen.getByRole('list', { name: '推薦刷卡組合前三名' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('多支付神卡');
    expect(items[0]).toHaveTextContent('LINE Pay');
    expect(items[1]).toHaveTextContent('穩健二號卡');
    expect(items[2]).toHaveTextContent('備用三號卡');

    // Collapsed by default
    expect(items[0]).not.toHaveTextContent('LINE Pay 餐飲加碼');
    expect(items[0]).not.toHaveTextContent('同卡其他支付方式');

    // Expand #1 card to inspect rule breakdown and other payment methods
    const expandButton = within(items[0]!).getByRole('button', {
      name: /展開明細/,
    });
    expect(expandButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(expandButton);

    expect(expandButton).toHaveAttribute('aria-expanded', 'true');
    // Still strictly 3 listitems in Top 3 list
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);

    // Layer breakdown details visible
    expect(items[0]).toHaveTextContent('基礎層');
    expect(items[0]).toHaveTextContent('一般基本 1%');
    expect(items[0]).toHaveTextContent('加碼層・額外疊加');
    expect(items[0]).toHaveTextContent('LINE Pay 餐飲加碼');
    expect(items[0]).toHaveTextContent('10,000');

    // Other payment methods on same card visible
    expect(items[0]).toHaveTextContent('同卡其他支付方式');
    expect(items[0]).toHaveTextContent('街口支付');
    expect(items[0]).toHaveTextContent('2.5%');
    expect(items[0]).toHaveTextContent('實體刷卡');
    expect(items[0]).toHaveTextContent('1.0%');

    // Collapse back
    await user.click(expandButton);
    expect(expandButton).toHaveAttribute('aria-expanded', 'false');
    expect(items[0]).not.toHaveTextContent('同卡其他支付方式');

    // Switch to foreign scenario where all 3 cards tie at 3.0%:
    // Tie-break: unlimited (#1 multi-pay-card) > ceiling 10k no-switch (#2 card-two) > ceiling 10k switchable (#3 card-three)
    await user.click(screen.getByRole('button', { name: '海外實體消費' }));
    const tiedItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(tiedItems[0]).toHaveTextContent('多支付神卡');
    expect(tiedItems[1]).toHaveTextContent('穩健二號卡');
    expect(tiedItems[2]).toHaveTextContent('備用三號卡');
  });

  it('supports fuzzy Chinese/English alias search (711, 小七, px, jp) and 1-tap high-frequency quick shortcuts', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createPrepopulatedStorage(SAMPLE_WALLET.cardIds)}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
      />,
    );

    const searchInput = screen.getByRole('searchbox', {
      name: '搜尋消費場景或精選商家',
    });

    // Search '711' -> hits 7-ELEVEN
    await user.type(searchInput, '711');
    const suggestions711 = screen.getByRole('list', { name: '搜尋建議' });
    await user.click(
      within(suggestions711).getByRole('button', { name: /7-ELEVEN/ }),
    );
    expect(
      screen.getByRole('heading', { name: /7-ELEVEN・最佳刷卡組合/ }),
    ).toBeInTheDocument();
    const sevenItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(sevenItems[0]).toHaveTextContent('玉山 U Bear 信用卡');
    expect(sevenItems[0]).toHaveTextContent('LINE Pay');
    expect(sevenItems[0]).toHaveTextContent('3.0%');

    // Search '小七' -> also hits 7-ELEVEN
    await user.type(searchInput, '小七');
    expect(
      within(screen.getByRole('list', { name: '搜尋建議' })).getByRole(
        'button',
        { name: /7-ELEVEN/ },
      ),
    ).toBeInTheDocument();
    await user.clear(searchInput);

    // Search 'px' -> hits 全聯福利中心
    await user.type(searchInput, 'px');
    await user.click(
      within(screen.getByRole('list', { name: '搜尋建議' })).getByRole(
        'button',
        { name: /全聯福利中心/ },
      ),
    );
    expect(
      screen.getByRole('heading', { name: /全聯福利中心・最佳刷卡組合/ }),
    ).toBeInTheDocument();
    const pxItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(pxItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(pxItems[0]).toHaveTextContent('實體刷卡');
    expect(pxItems[0]).toHaveTextContent('2.0%');

    // Search 'jp' -> hits 日本實體商店
    await user.type(searchInput, 'jp');
    await user.click(
      within(screen.getByRole('list', { name: '搜尋建議' })).getByRole(
        'button',
        { name: /日本實體商店/ },
      ),
    );
    expect(
      screen.getByRole('heading', { name: /日本實體商店・最佳刷卡組合/ }),
    ).toBeInTheDocument();
    const jpItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(jpItems[0]).toHaveTextContent('星展 eco 永續卡');
    expect(jpItems[0]).toHaveTextContent('5.0%');

    // 1-tap quick shortcuts work directly below the search box
    const shortcutGroup = screen.getByRole('group', {
      name: '高頻消費場景捷徑',
    });
    expect(
      within(shortcutGroup).getByRole('button', { name: '超商消費' }),
    ).toBeInTheDocument();
    expect(
      within(shortcutGroup).getByRole('button', { name: '加油' }),
    ).toBeInTheDocument();
    expect(
      within(shortcutGroup).getByRole('button', { name: '交通' }),
    ).toBeInTheDocument();

    await user.click(
      within(shortcutGroup).getByRole('button', { name: '全聯' }),
    );
    expect(
      screen.getByRole('heading', { name: /全聯福利中心・最佳刷卡組合/ }),
    ).toBeInTheDocument();
  });

  it('offers 1-tap category fallback options when searching an unknown merchant name (e.g. 巷口拉麵)', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createPrepopulatedStorage(SAMPLE_WALLET.cardIds)}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
      />,
    );

    const searchInput = screen.getByRole('searchbox', {
      name: '搜尋消費場景或精選商家',
    });

    await user.type(searchInput, '巷口拉麵');

    const fallbackRegion = screen.getByRole('region', {
      name: '未收錄商家分類回退',
    });
    expect(fallbackRegion).toHaveTextContent('巷口拉麵');

    const fallbackButtons = within(fallbackRegion).getAllByRole('button');
    expect(fallbackButtons[0]).toHaveTextContent('國內餐飲');
    expect(fallbackButtons[1]).toHaveTextContent('國內一般消費');

    await user.click(fallbackButtons[0]!);

    expect(searchInput).toHaveValue('');
    expect(
      screen.getByRole('heading', { name: /國內餐飲・最佳刷卡組合/ }),
    ).toBeInTheDocument();
    const diningItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(diningItems[0]).toHaveTextContent('永豐 SPORT 卡');
    expect(diningItems[0]).toHaveTextContent('5.0%');
  });

  it('filters results live via Payment Method quick filter pills', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createPrepopulatedStorage(SAMPLE_WALLET.cardIds)}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
      />,
    );

    await user.click(screen.getByRole('button', { name: '國內餐飲' }));

    const filterGroup = screen.getByRole('group', { name: '支付方式篩選' });
    expect(
      within(filterGroup).getByRole('button', { name: '全部' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Filter to LINE Pay only
    await user.click(
      within(filterGroup).getByRole('button', { name: 'LINE Pay' }),
    );
    expect(
      within(filterGroup).getByRole('button', { name: 'LINE Pay' }),
    ).toHaveAttribute('aria-pressed', 'true');

    const linePayItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(linePayItems).toHaveLength(2);
    for (const item of linePayItems) {
      expect(item).toHaveTextContent('LINE Pay');
    }
    expect(linePayItems[0]).toHaveTextContent('玉山 U Bear 信用卡');
    expect(linePayItems[0]).toHaveTextContent('3.0%');

    // Filter to 實體刷卡 only
    await user.click(
      within(filterGroup).getByRole('button', { name: '實體刷卡' }),
    );
    const physicalItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(physicalItems).toHaveLength(3);
    for (const item of physicalItems) {
      expect(item).toHaveTextContent('實體刷卡');
    }
    expect(physicalItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(physicalItems[0]).toHaveTextContent('3.0%');

    // Reset to 全部
    await user.click(within(filterGroup).getByRole('button', { name: '全部' }));
    const allItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(allItems[0]).toHaveTextContent('永豐 SPORT 卡');
    expect(allItems[0]).toHaveTextContent('Apple Pay');
    expect(allItems[1]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(allItems[1]).toHaveTextContent('實體刷卡');
  });

  it('surfaces Merchant Payment Acceptance restrictions and General Spend Exclusion in LookupView', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createPrepopulatedStorage(SAMPLE_WALLET.cardIds)}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
      />,
    );

    // Select 全聯 (both Merchant Payment Acceptance and General Spend Exclusion)
    await user.click(screen.getByRole('button', { name: '全聯' }));
    expect(screen.getByText(/商家收款限制/)).toBeInTheDocument();
    expect(screen.getAllByText(/非一般消費排除/).length).toBeGreaterThanOrEqual(
      1,
    );

    const pxItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(pxItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(pxItems[0]).toHaveTextContent('2.0%');
    expect(pxItems[0]).not.toHaveTextContent('非一般消費排除');
    expect(pxItems[1]).toHaveTextContent('0.0%');
    expect(pxItems[1]).toHaveTextContent('非一般消費排除');

    // Filtering 全聯 by unsupported LINE Pay shows empty acceptance message
    const filterGroup = screen.getByRole('group', { name: '支付方式篩選' });
    await user.click(
      within(filterGroup).getByRole('button', { name: 'LINE Pay' }),
    );
    expect(
      screen.queryByRole('list', { name: '推薦刷卡組合前三名' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/不支援「LINE Pay」/)).toBeInTheDocument();

    // Reset filter and select 水電繳費 (General Spend Exclusion for all payment methods)
    await user.click(within(filterGroup).getByRole('button', { name: '全部' }));
    await user.click(screen.getByRole('button', { name: '水電繳費' }));
    const utilItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    for (const item of utilItems) {
      expect(item).toHaveTextContent('0.0%');
      expect(item).toHaveTextContent('非一般消費排除');
    }

    // Search 好市多 (Costco requires fubon-costco -> empty with default wallet)
    const searchInput = screen.getByRole('searchbox', {
      name: '搜尋消費場景或精選商家',
    });
    await user.type(searchInput, 'costco');
    await user.click(
      within(screen.getByRole('list', { name: '搜尋建議' })).getByRole(
        'button',
        { name: /好市多/ },
      ),
    );
    expect(
      screen.queryByRole('list', { name: '推薦刷卡組合前三名' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/好市多.*商家收款限制/)).toBeInTheDocument();
  });

  it('shows 1-step empty-wallet onboarding on first visit and lets user select cards with local persistence', async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    // First visit with empty storage shows 1-step onboarding
    expect(
      screen.getByRole('heading', { name: '建立我的卡包' }),
    ).toBeInTheDocument();

    // Select 2 specific cards from catalog
    await user.click(
      screen.getByRole('checkbox', { name: /國泰世華 CUBE 卡/ }),
    );
    await user.click(screen.getByRole('checkbox', { name: /玉山 Unicard/ }));
    await user.click(screen.getByRole('button', { name: /完成建立卡包/ }));

    // Enters lookup view comparing only the 2 selected cards
    expect(
      screen.queryByRole('heading', { name: '建立我的卡包' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/已比較卡包 2 張卡/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '國內餐飲' }));
    const items = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(items[1]).toHaveTextContent('玉山 Unicard');

    // Remounting restores persisted wallet without showing onboarding again
    unmount();
    render(<App storage={storage} clock={clock} />);
    expect(
      screen.queryByRole('heading', { name: '建立我的卡包' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/已比較卡包 2 張卡/)).toBeInTheDocument();
  });

  it('lets first-visit user load sample wallet in one click from onboarding and persists across remount', async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    expect(
      screen.getByRole('heading', { name: '建立我的卡包' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '載入範例卡包' }));

    expect(
      screen.queryByRole('heading', { name: '建立我的卡包' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/已比較卡包 5 張卡/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '國內餐飲' }));
    const items = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('永豐 SPORT 卡');

    // Remounting skips onboarding and preserves sample wallet
    unmount();
    render(<App storage={storage} clock={clock} />);
    expect(
      screen.queryByRole('heading', { name: '建立我的卡包' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/已比較卡包 5 張卡/)).toBeInTheDocument();
  });

  it('searches catalog, shows issuer/verified date/rule validity summary, toggles cards in/out, and persists across remount', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(['cathay-cube', 'fubon-j']);
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    // Open Wallet view
    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '我的卡包' }));

    const catalogList = screen.getByRole('list', { name: '卡片目錄列表' });
    expect(within(catalogList).getAllByRole('listitem')).toHaveLength(
      SEED_CARD_CATALOG.cards.length,
    );

    // Verify metadata: issuer, verifiedAt, and rule validity summary are clearly shown
    const cubeCheckbox = screen.getByRole('checkbox', {
      name: /國泰世華 CUBE 卡/,
    });
    const richartCheckbox = screen.getByRole('checkbox', {
      name: /台新 Richart 卡/,
    });
    const fubonCheckbox = screen.getByRole('checkbox', {
      name: /台北富邦 J 卡/,
    });

    expect(cubeCheckbox).toBeChecked();
    expect(fubonCheckbox).toBeChecked();
    expect(richartCheckbox).not.toBeChecked();

    expect(catalogList).toHaveTextContent('國泰世華');
    expect(catalogList).toHaveTextContent('2026-12-21');
    expect(catalogList).toHaveTextContent('2026-07-01 ~ 2026-12-31');

    // Search catalog for '台新' -> filters down to Richart card and toggle it ON
    const searchInput = screen.getByRole('searchbox', { name: '搜尋卡片目錄' });
    await user.type(searchInput, '台新');
    expect(within(catalogList).getAllByRole('listitem')).toHaveLength(1);
    await user.click(screen.getByRole('checkbox', { name: /台新 Richart 卡/ }));
    expect(
      screen.getByRole('checkbox', { name: /台新 Richart 卡/ }),
    ).toBeChecked();

    // Clear search and remove CUBE card from wallet
    await user.clear(searchInput);
    expect(within(catalogList).getAllByRole('listitem')).toHaveLength(
      SEED_CARD_CATALOG.cards.length,
    );
    await user.click(
      screen.getByRole('checkbox', { name: /國泰世華 CUBE 卡/ }),
    );
    expect(
      screen.getByRole('checkbox', { name: /國泰世華 CUBE 卡/ }),
    ).not.toBeChecked();

    // Switch back to Lookup view -> Top 3 reflects updated wallet immediately
    await user.click(within(primaryNav).getByRole('button', { name: '查回饋' }));
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));
    const lookupItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(lookupItems).toHaveLength(2);
    expect(lookupItems[0]).toHaveTextContent('台新 Richart 卡');
    expect(lookupItems[1]).toHaveTextContent('台北富邦 J 卡');

    // Remount App (simulate browser reload) -> persisted wallet state is restored intact
    unmount();
    window.location.hash = '#/wallet';
    render(<App storage={storage} clock={clock} />);

    expect(
      screen.getByRole('checkbox', { name: /台新 Richart 卡/ }),
    ).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: /台北富邦 J 卡/ }),
    ).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: /國泰世華 CUBE 卡/ }),
    ).not.toBeChecked();
  });

  it('strictly ranks only wallet cards in Top 3 and reveals best unowned catalog combo via bottom toggle without mixing it into Top 3', async () => {
    const user = userEvent.setup();
    // Wallet holds only fubon-j and esun-unicard; CUBE (3.3% dining) and @GoGo (3.8% online) are unowned
    const storage = createPrepopulatedStorage(['fubon-j', 'esun-unicard']);
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    render(<App storage={storage} clock={clock} />);

    await user.click(screen.getByRole('button', { name: '國內餐飲' }));

    // Top 3 strictly excludes unowned CUBE card
    const topList = screen.getByRole('list', { name: '推薦刷卡組合前三名' });
    const ownedItems = within(topList).getAllByRole('listitem');
    expect(ownedItems).toHaveLength(2);
    expect(ownedItems[0]).toHaveTextContent('玉山 Unicard');
    expect(ownedItems[1]).toHaveTextContent('台北富邦 J 卡');
    expect(screen.queryByText('國泰世華 CUBE 卡')).not.toBeInTheDocument();

    // Bottom switch is OFF by default
    const unownedSwitch = screen.getByRole('switch', {
      name: /也看看未持有卡片的目錄最佳解/,
    });
    expect(unownedSwitch).toHaveAttribute('aria-checked', 'false');
    expect(
      screen.queryByRole('region', { name: '未持有卡片目錄最佳解' }),
    ).not.toBeInTheDocument();

    // Turning switch ON reveals best unowned catalog card separately without altering Top 3
    await user.click(unownedSwitch);
    expect(unownedSwitch).toHaveAttribute('aria-checked', 'true');
    expect(within(topList).getAllByRole('listitem')).toHaveLength(2);
    expect(topList).not.toHaveTextContent('國泰世華 CUBE 卡');

    const unownedRegion = screen.getByRole('region', {
      name: '未持有卡片目錄最佳解',
    });
    expect(unownedRegion).toHaveTextContent('永豐 SPORT 卡');
    expect(unownedRegion).toHaveTextContent('Apple Pay');
    expect(unownedRegion).toHaveTextContent('5.0%');
    expect(unownedRegion).toHaveTextContent('豐點');

    // Switching scenario updates the unowned reference card too
    await user.click(screen.getByRole('button', { name: '網購消費' }));
    expect(unownedRegion).toHaveTextContent('永豐 SPORT 卡');
    expect(unownedRegion).toHaveTextContent('5.0%');
    expect(unownedRegion).toHaveTextContent('豐點');
    expect(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).not.toHaveTextContent('永豐 SPORT 卡');

    // Turning switch OFF hides unowned catalog reference
    await user.click(unownedSwitch);
    expect(
      screen.queryByRole('region', { name: '未持有卡片目錄最佳解' }),
    ).not.toBeInTheDocument();
  });

  it('displays a prominent switchable plan badge only when the winning combo requires switching plans', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createPrepopulatedStorage(['cathay-cube', 'esun-ubear', 'dbs-eco'])}
        clock={createFixedClock('2026-12-20T12:00:00Z')}
      />,
    );

    // Domestic dining: CUBE (Lv2 unlimited) wins over U Bear (ceiling 7,500) with 樂饗購 plan (3.0%)
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));
    const diningItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(diningItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(diningItems[0]).toHaveTextContent('需切換至『樂饗購』方案');
    // Non-plan cards must not display a switchable plan badge
    expect(diningItems[1]).not.toHaveTextContent('需切換至');

    // Domestic general: no plan matches on CUBE, so no combo shows switchable plan badge
    await user.click(screen.getByRole('button', { name: '國內一般消費' }));
    const generalItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    for (const item of generalItems) {
      expect(item).not.toHaveTextContent('需切換至');
    }
  });

  it('toggles per-card qualifications (tiers and tasks) in WalletView, updates LookupView rankings immediately, and persists via StorageAdapter', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage([
      'cathay-cube',
      'esun-ubear',
      'dbs-eco',
    ]);
    const clock = createFixedClock('2026-12-20T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    // Baseline on 國內餐飲: CUBE (Level 2 default, unlimited) 3.0% > U Bear (autopay default, capped 7,500) 3.0%
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));
    const initialItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(initialItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(initialItems[0]).toHaveTextContent('3.0%');
    expect(initialItems[1]).toHaveTextContent('玉山 U Bear 信用卡');
    expect(initialItems[1]).toHaveTextContent('3.0%');

    // Navigate to WalletView and switch CUBE to Level 1
    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '我的卡包' }));

    const lv2Radio = screen.getByRole('radio', { name: /Level 2/ });
    const lv1Radio = screen.getByRole('radio', { name: /Level 1/ });
    expect(lv2Radio).toBeChecked();
    expect(lv1Radio).not.toBeChecked();

    await user.click(lv1Radio);
    expect(lv1Radio).toBeChecked();

    // Return to LookupView: U Bear (3.0%) overtakes CUBE (now 2.0%)
    await user.click(within(primaryNav).getByRole('button', { name: '查回饋' }));
    await user.click(
      within(screen.getByRole('group', { name: '高頻消費場景捷徑' })).getByRole(
        'button',
        { name: '國內餐飲' },
      ),
    );
    const afterTierItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(afterTierItems[0]).toHaveTextContent('玉山 U Bear 信用卡');
    expect(afterTierItems[0]).toHaveTextContent('3.0%');
    expect(
      afterTierItems.find((el) => el.textContent?.includes('國泰世華 CUBE 卡')),
    ).toHaveTextContent('2.0%');

    // Navigate to WalletView and uncheck U Bear autopay task
    await user.click(within(primaryNav).getByRole('button', { name: '我的卡包' }));
    const ubearRow = screen
      .getByText('玉山 U Bear 信用卡')
      .closest('li') as HTMLElement;
    const autopayCheckbox = within(ubearRow).getByRole('checkbox', {
      name: /帳單 e 化＋玉山帳戶自扣/,
    });
    expect(autopayCheckbox).toBeChecked();
    await user.click(autopayCheckbox);
    expect(autopayCheckbox).not.toBeChecked();

    // Return to LookupView on 網購消費: U Bear drops from 3.0% to 0.5%
    await user.click(within(primaryNav).getByRole('button', { name: '查回饋' }));
    await user.click(screen.getByRole('button', { name: '網購消費' }));
    const onlineItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(onlineItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(onlineItems[0]).toHaveTextContent('2.0%');

    // Remount App with same storage: modified qualifications persist
    unmount();
    window.location.hash = '#/lookup';
    render(<App storage={storage} clock={clock} />);
    await user.click(
      within(screen.getByRole('group', { name: '高頻消費場景捷徑' })).getByRole(
        'button',
        { name: '國內餐飲' },
      ),
    );
    const persistedItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    // Persisted: CUBE Lv1 (2.0%) > eco (1.0%) > U Bear (0.5%)
    expect(persistedItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(persistedItems[0]).toHaveTextContent('2.0%');
    expect(persistedItems[1]).toHaveTextContent('星展 eco 永續卡');
    expect(persistedItems[1]).toHaveTextContent('1.0%');
    expect(persistedItems[2]).toHaveTextContent('玉山 U Bear 信用卡');
    expect(persistedItems[2]).toHaveTextContent('0.5%');
  });

  it('ranks foreign spend by gross rate and displays 1.5% FTF or fee-free badges only on foreign scenarios (ADR-0003)', async () => {
    const user = userEvent.setup();
    const foreignCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [
        {
          id: 'domestic_general',
          label: '國內一般消費',
          category: 'general',
          region: 'domestic',
          channel: 'in_person',
        },
        {
          id: 'foreign_jp',
          label: '日本實體消費',
          category: 'general',
          region: 'foreign',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'jp-physical',
          name: '旅日實體卡',
          issuer: '台北富邦',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'jp-phys-dom',
              label: '國內 1%',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
            {
              id: 'jp-phys-for',
              label: '海外 3.5%',
              layer: 'base',
              ratePercent: 3.5,
              currencyId: 'cashback',
              regions: ['foreign'],
            },
          ],
        },
        {
          id: 'jp-paypay-qr',
          name: '日本掃碼免手續費卡',
          issuer: '玉山銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['jkopay'],
          rules: [
            {
              id: 'jp-qr-for',
              label: '街口日本 3.0%',
              layer: 'base',
              ratePercent: 3.0,
              currencyId: 'cashback',
              regions: ['foreign'],
            },
          ],
        },
      ],
    };

    render(
      <App
        storage={createPrepopulatedStorage(['jp-physical', 'jp-paypay-qr'])}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
        catalog={foreignCatalog}
      />,
    );

    // Domestic scenario shows no foreign fee badges
    const domesticItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(domesticItems[0]).not.toHaveTextContent('國外交易手續費');
    expect(domesticItems[0]).not.toHaveTextContent('免手續費');

    // Foreign scenario ranks gross 3.5% ahead of fee-free 3.0% and annotates both badges
    await user.click(screen.getByRole('button', { name: '日本實體消費' }));
    const foreignItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(foreignItems).toHaveLength(2);
    expect(foreignItems[0]).toHaveTextContent('旅日實體卡');
    expect(foreignItems[0]).toHaveTextContent('3.5%');
    expect(foreignItems[0]).toHaveTextContent('另收 1.5% 國外交易手續費');
    expect(foreignItems[1]).toHaveTextContent('日本掃碼免手續費卡');
    expect(foreignItems[1]).toHaveTextContent('3.0%');
    expect(foreignItems[1]).toHaveTextContent('免手續費');
  });

  it('keeps expired rules ranked and displays an expiration warning badge after validTo via injected Clock', () => {
    const validityCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [
        {
          id: 'domestic_dining',
          label: '國內餐飲',
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'card-half-year',
          name: '半年權益卡',
          issuer: '銀行 A',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'hy-dining',
              label: '上半年餐飲 4%',
              layer: 'base',
              ratePercent: 4,
              currencyId: 'cashback',
              categories: ['dining'],
              validity: { validFrom: '2026-01-01', validTo: '2026-06-30' },
            },
          ],
        },
        {
          id: 'card-full-year',
          name: '全年權益卡',
          issuer: '銀行 B',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'fy-dining',
              label: '全年餐飲 2%',
              layer: 'base',
              ratePercent: 2,
              currencyId: 'cashback',
              categories: ['dining'],
              validity: { validFrom: '2026-01-01', validTo: '2026-12-31' },
            },
          ],
        },
      ],
    };

    const storage = createPrepopulatedStorage([
      'card-half-year',
      'card-full-year',
    ]);

    // On validTo day (2026-06-30): no expiration warning
    const { unmount } = render(
      <App
        storage={storage}
        clock={createFixedClock('2026-06-30T12:00:00Z')}
        catalog={validityCatalog}
      />,
    );
    const validDayItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(validDayItems[0]).toHaveTextContent('半年權益卡');
    expect(validDayItems[0]).toHaveTextContent('4.0%');
    expect(validDayItems[0]).not.toHaveTextContent('權益已過期／待確認');
    expect(validDayItems[1]).not.toHaveTextContent('權益已過期／待確認');

    // Day after validTo (2026-07-01): expired rule remains #1 at 4.0% with warning badge
    unmount();
    render(
      <App
        storage={storage}
        clock={createFixedClock('2026-07-01T00:00:00Z')}
        catalog={validityCatalog}
      />,
    );
    const expiredDayItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(expiredDayItems[0]).toHaveTextContent('半年權益卡');
    expect(expiredDayItems[0]).toHaveTextContent('4.0%');
    expect(expiredDayItems[0]).toHaveTextContent('權益已過期／待確認');
    expect(expiredDayItems[1]).toHaveTextContent('全年權益卡');
    expect(expiredDayItems[1]).not.toHaveTextContent('權益已過期／待確認');
  });

  it('displays currency valuation table in SettingsView, persists edits, dynamically re-ranks LookupView Top 3, and supports resetting to defaults', async () => {
    const user = userEvent.setup();
    const valuationCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'tree_points', name: '小樹點', defaultTwdValue: 1, unitLabel: '點' },
        { id: 'miles', name: '航空哩程', defaultTwdValue: 0.4, unitLabel: '哩' },
      ],
      scenarios: [
        {
          id: 'domestic_dining',
          label: '國內餐飲',
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'miles-18',
          name: '旅人哩程卡',
          issuer: '匯豐銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'm18-base',
              label: '國內一般每 18 元 1 哩',
              layer: 'base',
              pricingMode: 'per_spend_unit',
              spendPerUnitTwd: 18,
              currencyId: 'miles',
              rewardCap: { amount: 500, period: 'monthly' },
            },
          ],
        },
        {
          id: 'points-3',
          name: '小樹點 3% 卡',
          issuer: '國泰世華',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'p3-base',
              label: '餐飲回饋 3%',
              layer: 'base',
              ratePercent: 3,
              currencyId: 'tree_points',
            },
          ],
        },
        {
          id: 'cash-25',
          name: '現金 2.5% 卡',
          issuer: '玉山銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'c25-base',
              label: '國內一般 2.5%',
              layer: 'base',
              ratePercent: 2.5,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const storage = createPrepopulatedStorage([
      'miles-18',
      'points-3',
      'cash-25',
    ]);
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    const { unmount } = render(
      <App storage={storage} clock={clock} catalog={valuationCatalog} />,
    );

    // Default valuations: points-3 (3.0%) > cash-25 (2.5%) > miles-18 (18元/哩 = 2.22%)
    const initialItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(initialItems.map((el) => el.textContent)).toEqual([
      expect.stringContaining('小樹點 3% 卡'),
      expect.stringContaining('現金 2.5% 卡'),
      expect.stringContaining('旅人哩程卡'),
    ]);
    expect(initialItems[0]).toHaveTextContent('3.0%');
    expect(initialItems[0]).toHaveTextContent('3.0% 小樹點');
    expect(initialItems[2]).toHaveTextContent('2.22%');
    expect(initialItems[2]).toHaveTextContent('18 元/哩');
    expect(initialItems[2]).toHaveTextContent('航空哩程');

    // Entering NT$18,000 hits 500-mile cap (spend ceiling NT$9,000), showing raw units + TWD value
    const spendInput = screen.getByLabelText('消費金額（選填）');
    await user.type(spendInput, '18000');
    const spendItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    const milesSpendCard = spendItems.find((el) =>
      el.textContent?.includes('旅人哩程卡'),
    )!;
    expect(milesSpendCard).toHaveTextContent('500 哩');
    expect(milesSpendCard).toHaveTextContent('NT$200');
    expect(milesSpendCard).toHaveTextContent('已達回饋上限');
    await user.click(within(milesSpendCard).getByRole('button', { name: /展開明細/ }));
    expect(milesSpendCard).toHaveTextContent('18 元/哩');
    expect(milesSpendCard).toHaveTextContent('500 哩');
    await user.clear(spendInput);

    // Navigate to Settings -> inspect valuation table defaults
    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '設定' }));

    const valuationTable = screen.getByRole('region', { name: '點數估值表' });
    const resetBtn = within(valuationTable).getByRole('button', {
      name: '重設為預設估值',
    });
    expect(resetBtn).toBeDisabled();

    const cashbackInput = within(valuationTable).getByLabelText(
      /刷卡金估值/,
    ) as HTMLInputElement;
    const pointsInput = within(valuationTable).getByLabelText(
      /小樹點估值/,
    ) as HTMLInputElement;
    const milesInput = within(valuationTable).getByLabelText(
      /航空哩程估值/,
    ) as HTMLInputElement;

    expect(cashbackInput.value).toBe('1');
    expect(pointsInput.value).toBe('1');
    expect(milesInput.value).toBe('0.4');

    // Raise miles valuation to 0.6 -> 100*0.6/18 = 3.33%
    // Lower tree_points valuation to 0.5 -> 3%*0.5 = 1.5%
    await user.clear(milesInput);
    await user.type(milesInput, '0.6');
    await user.clear(pointsInput);
    await user.type(pointsInput, '0.5');
    expect(resetBtn).toBeEnabled();

    // Return to LookupView -> ranking immediately updates
    await user.click(within(primaryNav).getByRole('button', { name: '查回饋' }));
    const updatedItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(updatedItems[0]).toHaveTextContent('旅人哩程卡');
    expect(updatedItems[0]).toHaveTextContent('3.33%');
    expect(updatedItems[0]).toHaveTextContent('18 元/哩');
    expect(updatedItems[1]).toHaveTextContent('現金 2.5% 卡');
    expect(updatedItems[1]).toHaveTextContent('2.5%');
    expect(updatedItems[2]).toHaveTextContent('小樹點 3% 卡');
    expect(updatedItems[2]).toHaveTextContent('1.5%');

    // Remount preserves custom valuations via StorageAdapter
    unmount();
    render(<App storage={storage} clock={clock} catalog={valuationCatalog} />);
    const persistedItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(persistedItems[0]).toHaveTextContent('旅人哩程卡');
    expect(persistedItems[0]).toHaveTextContent('3.33%');

    // Reset to defaults in Settings -> restores original ranking
    const navAfterRemount = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(navAfterRemount).getByRole('button', { name: '設定' }));
    await user.click(
      screen.getByRole('button', { name: '重設為預設估值' }),
    );
    expect(
      (screen.getByLabelText(/航空哩程估值/) as HTMLInputElement).value,
    ).toBe('0.4');
    expect(
      (screen.getByLabelText(/小樹點估值/) as HTMLInputElement).value,
    ).toBe('1');

    await user.click(within(navAfterRemount).getByRole('button', { name: '查回饋' }));
    const resetItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(resetItems[0]).toHaveTextContent('小樹點 3% 卡');
    expect(resetItems[0]).toHaveTextContent('3.0%');
    expect(resetItems[2]).toHaveTextContent('旅人哩程卡');
    expect(resetItems[2]).toHaveTextContent('2.22%');
  });

  it('includes a representative miles card in the seed catalog that uses per-spend-unit pricing when added to wallet', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createPrepopulatedStorage(['hsbc-travel-signature', 'ctbc-linepay'])}
        clock={createFixedClock('2026-12-20T12:00:00Z')}
      />,
    );

    await user.click(screen.getByRole('button', { name: '國內一般消費' }));
    const items = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('匯豐 旅人御璽卡');
    expect(items[0]).toHaveTextContent('2.22%');
    expect(items[0]).toHaveTextContent('18 元/哩');
  });

  it('adds, validates, edits, persists, and deletes a standalone custom card via the progressive editor in WalletView', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(SAMPLE_WALLET.cardIds);
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    // Navigate to WalletView
    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '我的卡包' }));

    // Open progressive editor for a new custom card
    await user.click(screen.getByRole('button', { name: '新增自訂卡片' }));
    const editor = screen.getByRole('form', { name: '新增自訂卡片' });

    // Validation: empty card name & negative domestic rate block saving
    const domesticInput = within(editor).getByLabelText('國內基本回饋 (%)');
    await user.clear(domesticInput);
    await user.type(domesticInput, '-1');
    await user.click(within(editor).getByRole('button', { name: '儲存卡片' }));

    const alert = within(editor).getByRole('alert');
    expect(alert).toHaveTextContent('卡名');
    expect(alert).toHaveTextContent('回饋率');

    // Fill concise default fields + quick bonus rule
    await user.type(within(editor).getByLabelText('卡名'), '我的地方神卡');
    await user.type(within(editor).getByLabelText('發卡行'), '地方銀行');
    await user.clear(domesticInput);
    await user.type(domesticInput, '1.5');
    const foreignInput = within(editor).getByLabelText('海外基本回饋 (%)');
    await user.clear(foreignInput);
    await user.type(foreignInput, '3');

    await user.click(within(editor).getByRole('button', { name: '新增條件加碼' }));
    await user.type(within(editor).getByLabelText('加碼規則 1 名稱'), '餐飲限時加碼');
    await user.selectOptions(
      within(editor).getByLabelText('加碼規則 1 類別'),
      'dining',
    );
    const bonusRateInput = within(editor).getByLabelText('加碼規則 1 回饋率 (%)');
    await user.clear(bonusRateInput);
    await user.type(bonusRateInput, '4');
    await user.type(within(editor).getByLabelText('加碼規則 1 上限'), '500');

    await user.click(within(editor).getByRole('button', { name: '儲存卡片' }));

    // Custom card appears in WalletView as owned + badged 自訂卡片
    const cardList = screen.getByRole('list', { name: '卡片目錄列表' });
    const customRow = within(cardList)
      .getByText('我的地方神卡')
      .closest('li') as HTMLElement;
    expect(customRow).toHaveTextContent('自訂卡片');
    expect(customRow).toHaveTextContent('已加入卡包');

    // Immediately ranked #1 in LookupView for 國內餐飲 (1.5% + 4% = 5.5%)
    await user.click(within(primaryNav).getByRole('button', { name: '查回饋' }));
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));
    const lookupItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(lookupItems[0]).toHaveTextContent('我的地方神卡');
    expect(lookupItems[0]).toHaveTextContent('5.5%');

    // Persists across remount
    unmount();
    render(<App storage={storage} clock={clock} />);
    await user.click(
      within(screen.getByRole('group', { name: '高頻消費場景捷徑' })).getByRole(
        'button',
        { name: '國內餐飲' },
      ),
    );
    expect(
      within(
        screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
      ).getAllByRole('listitem')[0],
    ).toHaveTextContent('我的地方神卡');

    // Edit custom card in WalletView
    const remountedNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(
      within(remountedNav).getByRole('button', { name: '我的卡包' }),
    );
    const reloadedRow = within(
      screen.getByRole('list', { name: '卡片目錄列表' }),
    )
      .getByText('我的地方神卡')
      .closest('li') as HTMLElement;
    await user.click(within(reloadedRow).getByRole('button', { name: '編輯規則' }));

    const editForm = screen.getByRole('form', { name: '編輯自訂卡片' });
    const editName = within(editForm).getByLabelText('卡名');
    await user.clear(editName);
    await user.type(editName, '地方神卡升級版');
    await user.click(within(editForm).getByRole('button', { name: '儲存卡片' }));

    const updatedRow = within(
      screen.getByRole('list', { name: '卡片目錄列表' }),
    )
      .getByText('地方神卡升級版')
      .closest('li') as HTMLElement;
    expect(updatedRow).toBeInTheDocument();

    // Delete custom card
    await user.click(within(updatedRow).getByRole('button', { name: '刪除' }));
    expect(
      within(screen.getByRole('list', { name: '卡片目錄列表' })).queryByText(
        '地方神卡升級版',
      ),
    ).not.toBeInTheDocument();

    // Removed from LookupView ranking
    await user.click(
      within(remountedNav).getByRole('button', { name: '查回饋' }),
    );
    await user.click(
      within(screen.getByRole('group', { name: '高頻消費場景捷徑' })).getByRole(
        'button',
        { name: '國內餐飲' },
      ),
    );
    expect(
      within(
        screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
      ).queryByText('地方神卡升級版'),
    ).not.toBeInTheDocument();
  });

  it('expands advanced editor section to configure switchable plans, qualifications, exclusions, and rule validity with expiration warning in LookupView', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(SAMPLE_WALLET.cardIds);
    const clock = createFixedClock('2026-07-05T12:00:00Z');

    render(<App storage={storage} clock={clock} />);

    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '我的卡包' }));
    await user.click(screen.getByRole('button', { name: '新增自訂卡片' }));

    const editor = screen.getByRole('form', { name: '新增自訂卡片' });

    // Advanced section is collapsed by default
    const advancedToggle = within(editor).getByRole('button', {
      name: /進階設定/,
    });
    expect(advancedToggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(advancedToggle);
    expect(advancedToggle).toHaveAttribute('aria-expanded', 'true');

    // Basic fields
    await user.type(within(editor).getByLabelText('卡名'), '限時活動卡');
    await user.type(within(editor).getByLabelText('發卡行'), '活動銀行');

    // Add switchable plan & qualification
    await user.click(within(editor).getByRole('button', { name: '新增切換方案' }));
    await user.type(within(editor).getByLabelText('切換方案 1 名稱'), '美食日');
    await user.click(within(editor).getByRole('button', { name: '新增卡片資格' }));
    await user.type(within(editor).getByLabelText('卡片資格 1 名稱'), '已登錄活動');

    // Add bonus rule bound to plan, qualification, excluded spend, and expired validTo date
    await user.click(within(editor).getByRole('button', { name: '新增條件加碼' }));
    await user.type(within(editor).getByLabelText('加碼規則 1 名稱'), '暑假餐飲快閃');
    await user.selectOptions(
      within(editor).getByLabelText('加碼規則 1 類別'),
      'dining',
    );
    const rateInput = within(editor).getByLabelText('加碼規則 1 回饋率 (%)');
    await user.clear(rateInput);
    await user.type(rateInput, '5');
    await user.selectOptions(
      within(editor).getByLabelText('加碼規則 1 切換方案'),
      screen.getByRole('option', { name: '美食日' }),
    );
    const bonusQualGroup = within(editor).getByRole('group', {
      name: '加碼規則 1 卡片資格',
    });
    await user.click(
      within(bonusQualGroup).getByRole('checkbox', { name: '已登錄活動' }),
    );
    await user.type(
      within(editor).getByLabelText('加碼規則 1 效期起日'),
      '2026-06-01',
    );
    await user.type(
      within(editor).getByLabelText('加碼規則 1 效期迄日'),
      '2026-06-30',
    );
    await user.click(
      within(editor).getByLabelText('適用於非一般消費排除場景'),
    );

    await user.click(within(editor).getByRole('button', { name: '儲存卡片' }));

    // Switch to LookupView -> 6% (1% base + 5% bonus), switchable plan badge & expired warning
    await user.click(within(primaryNav).getByRole('button', { name: '查回饋' }));
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));

    const topItem = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem')[0];
    expect(topItem).toHaveTextContent('限時活動卡');
    expect(topItem).toHaveTextContent('6.0%');
    expect(topItem).toHaveTextContent('美食日');
    expect(topItem).toHaveTextContent('權益已過期／待確認');
  });

  it('creates a RuleOverride for a built-in card, preserves it when a newer CardCatalog is injected, flags the update, and resets in one click', async () => {
    const user = userEvent.setup();
    const v1Catalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [
        {
          id: 'domestic_dining',
          label: '國內餐飲',
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'builtin-card-a',
          name: '內建主力卡',
          issuer: '示範銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'a-base',
              label: '一般回饋',
              layer: 'base',
              ratePercent: 2,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const v2Catalog: CardCatalog = {
      ...v1Catalog,
      version: 2,
      updatedAt: '2026-07-01',
      cards: [
        {
          id: 'builtin-card-a',
          name: '內建主力卡',
          issuer: '示範銀行',
          version: 2,
          verifiedAt: '2026-07-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'a-base-v2',
              label: '新版一般回饋',
              layer: 'base',
              ratePercent: 3.5,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const storage = createPrepopulatedStorage(['builtin-card-a']);
    const clock = createFixedClock('2026-06-15T12:00:00Z');

    const { unmount } = render(
      <App storage={storage} clock={clock} catalog={v1Catalog} />,
    );

    // Edit built-in card to create a RuleOverride (2% -> 4.5%)
    const nav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav).getByRole('button', { name: '我的卡包' }));
    const builtinRow = within(
      screen.getByRole('list', { name: '卡片目錄列表' }),
    )
      .getByText('內建主力卡')
      .closest('li') as HTMLElement;
    await user.click(within(builtinRow).getByRole('button', { name: '編輯規則' }));

    const overrideForm = screen.getByRole('form', {
      name: '覆寫內建卡片：內建主力卡',
    });
    const domesticRate = within(overrideForm).getByLabelText('國內基本回饋 (%)');
    await user.clear(domesticRate);
    await user.type(domesticRate, '4.5');
    await user.click(
      within(overrideForm).getByRole('button', { name: '儲存規則覆寫' }),
    );

    // Badged as 已自訂覆寫 (not yet outdated)
    const overriddenRow = within(
      screen.getByRole('list', { name: '卡片目錄列表' }),
    )
      .getByText('內建主力卡')
      .closest('li') as HTMLElement;
    expect(overriddenRow).toHaveTextContent('已自訂覆寫');
    expect(overriddenRow).not.toHaveTextContent('內建目錄已有較新版本');

    // Immediate effect in LookupView
    await user.click(within(nav).getByRole('button', { name: '查回饋' }));
    expect(
      within(
        screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
      ).getAllByRole('listitem')[0],
    ).toHaveTextContent('4.5%');

    // Inject newer v2 catalog (simulating app release updating built-in catalog)
    unmount();
    render(<App storage={storage} clock={clock} catalog={v2Catalog} />);

    // Override is preserved (still 4.5%, NOT silently overwritten by v2's 3.5%)
    expect(
      within(
        screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
      ).getAllByRole('listitem')[0],
    ).toHaveTextContent('4.5%');

    // WalletView shows both 已自訂覆寫 and 內建目錄已有較新版本
    const v2Nav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(v2Nav).getByRole('button', { name: '我的卡包' }));
    const v2Row = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('內建主力卡')
      .closest('li') as HTMLElement;
    expect(v2Row).toHaveTextContent('已自訂覆寫');
    expect(v2Row).toHaveTextContent('內建目錄已有較新版本');

    // 1-click reset clears override and immediately applies v2 built-in rule (3.5%)
    await user.click(
      within(v2Row).getByRole('button', { name: '還原為最新內建規則' }),
    );
    const resetRow = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('內建主力卡')
      .closest('li') as HTMLElement;
    expect(resetRow).not.toHaveTextContent('已自訂覆寫');
    expect(resetRow).not.toHaveTextContent('內建目錄已有較新版本');

    await user.click(within(v2Nav).getByRole('button', { name: '查回饋' }));
    expect(
      within(
        screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
      ).getAllByRole('listitem')[0],
    ).toHaveTextContent('3.5%');
  });

  it('exports full JSON backup, previews counts on import, preserves state on cancel, and restores Wallet/Settings/Lookup on confirm', async () => {
    const user = userEvent.setup();
    const clock = createFixedClock('2026-07-04T08:30:00.000Z');
    const sourceStorage = createMemoryStorage();

    // Set up realistic user state via the catalog and existing App flows
    const testCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-01-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
        { id: 'miles', name: '航空哩程', defaultTwdValue: 0.4, unitLabel: '哩' },
      ],
      scenarios: [
        {
          id: 'domestic_dining',
          label: '國內餐飲',
          category: 'dining',
          region: 'domestic',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'built-in-card',
          name: '內建測試卡',
          issuer: '測試銀行',
          version: 1,
          verifiedAt: '2026-01-01',
          supportedPaymentMethods: ['physical_card'],
          rules: [
            {
              id: 'base-1',
              label: '國內基本回饋',
              layer: 'base',
              ratePercent: 1,
              currencyId: 'cashback',
              regions: ['domestic'],
            },
          ],
        },
      ],
    };

    saveWalletState(sourceStorage, {
      wallet: { cardIds: ['built-in-card'] },
      isInitialized: true,
    });

    const firstRender = render(
      <App storage={sourceStorage} clock={clock} catalog={testCatalog} />,
    );

    // Create a rule override on built-in-card (1% -> 4%) and a custom card
    const nav1 = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav1).getByRole('button', { name: '我的卡包' }));
    const builtInRow = within(
      screen.getByRole('list', { name: '卡片目錄列表' }),
    )
      .getByText('內建測試卡')
      .closest('li') as HTMLElement;
    await user.click(
      within(builtInRow).getByRole('button', { name: '編輯規則' }),
    );
    const overrideForm = screen.getByRole('form', {
      name: '覆寫內建卡片：內建測試卡',
    });
    const rateInput = within(overrideForm).getByLabelText('國內基本回饋 (%)');
    await user.clear(rateInput);
    await user.type(rateInput, '4');
    await user.click(
      within(overrideForm).getByRole('button', { name: '儲存規則覆寫' }),
    );

    // Add a custom card (auto-added to wallet -> now 2 owned cards)
    await user.click(screen.getByRole('button', { name: '新增自訂卡片' }));
    const customForm = screen.getByRole('form', { name: '新增自訂卡片' });
    await user.type(within(customForm).getByLabelText('卡名'), '備份測試卡');
    await user.type(within(customForm).getByLabelText('發卡行'), '備份銀行');
    const customRateInput = within(customForm).getByLabelText('國內基本回饋 (%)');
    await user.clear(customRateInput);
    await user.type(customRateInput, '2.5');
    await user.click(
      within(customForm).getByRole('button', { name: '儲存卡片' }),
    );

    // Set a custom currency valuation in Settings
    await user.click(within(nav1).getByRole('button', { name: '設定' }));
    const milesInput = screen.getByLabelText('航空哩程估值（NT$／哩）');
    await user.clear(milesInput);
    await user.type(milesInput, '0.75');

    // Capture the downloaded JSON backup blob & filename
    let exportedBlob: Blob | null = null;
    let exportedFilename = '';
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      exportedBlob = blob instanceof Blob ? blob : null;
      return 'blob:whichcard-backup';
    });
    URL.revokeObjectURL = vi.fn();
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        exportedFilename = this.download;
      });

    try {
      const backupSection = screen.getByRole('region', { name: '備份與還原' });
      await user.click(
        within(backupSection).getByRole('button', { name: '匯出備份' }),
      );
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      anchorClickSpy.mockRestore();
    }

    expect(exportedFilename).toBe('whichcard-backup-2026-07-04.json');
    expect(exportedBlob).not.toBeNull();
    const exportedJson = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(exportedBlob!);
    });
    const parsedExport = JSON.parse(exportedJson);
    expect(parsedExport.version).toBe(1);
    expect(parsedExport.exportedAt).toBe('2026-07-04T08:30:00.000Z');
    firstRender.unmount();

    // Mount fresh empty storage (simulating cleared browser / new device)
    const targetStorage = createMemoryStorage();
    window.location.hash = '#/settings';
    render(<App storage={targetStorage} clock={clock} catalog={testCatalog} />);

    // Choose backup JSON file -> preview confirmation dialog appears
    const fileInput = screen.getByLabelText('匯入備份');
    const backupFile = new File([exportedJson], exportedFilename, {
      type: 'application/json',
    });
    await user.upload(fileInput, backupFile);

    const dialog = screen.getByRole('dialog', { name: '確認匯入備份' });
    expect(dialog).toHaveTextContent('持有卡片數');
    expect(dialog).toHaveTextContent('2');
    expect(dialog).toHaveTextContent('自訂卡片數');
    expect(dialog).toHaveTextContent('1');
    expect(dialog).toHaveTextContent('規則覆寫數');
    expect(dialog).toHaveTextContent('自訂估值數');
    expect(dialog).toHaveTextContent('匯出時間');
    expect(dialog).toHaveTextContent('2026-07-04');

    // Cancel leaves state completely untouched (empty wallet, default miles 0.4)
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(
      screen.queryByRole('dialog', { name: '確認匯入備份' }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('航空哩程估值（NT$／哩）')).toHaveValue(0.4);

    // Re-upload and confirm import
    await user.upload(fileInput, backupFile);
    const dialog2 = screen.getByRole('dialog', { name: '確認匯入備份' });
    await user.click(within(dialog2).getByRole('button', { name: '確認匯入' }));

    expect(screen.getByRole('status')).toHaveTextContent('已成功還原');
    // Settings view immediately reflects restored valuation
    expect(screen.getByLabelText('航空哩程估值（NT$／哩）')).toHaveValue(0.75);

    // Wallet view immediately reflects restored custom card & rule override
    const nav2 = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav2).getByRole('button', { name: '我的卡包' }));
    const walletList = screen.getByRole('list', { name: '卡片目錄列表' });
    expect(walletList).toHaveTextContent('備份測試卡');
    expect(walletList).toHaveTextContent('已自訂覆寫');

    // Lookup view immediately reflects restored override (4%) and custom card (2.5%)
    await user.click(within(nav2).getByRole('button', { name: '查回饋' }));
    const topItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(topItems).toHaveLength(2);
    expect(topItems[0]).toHaveTextContent('內建測試卡');
    expect(topItems[0]).toHaveTextContent('4.0%');
    expect(topItems[1]).toHaveTextContent('備份測試卡');
    expect(topItems[1]).toHaveTextContent('2.5%');
  });

  it('shows a clear error alert and leaves existing state untouched when importing invalid, corrupt, or unsupported-version backup files', async () => {
    const user = userEvent.setup();
    const clock = createFixedClock('2026-07-04T08:30:00.000Z');
    const storage = createPrepopulatedStorage(SAMPLE_WALLET.cardIds);
    const originalWalletSnapshot = storage.getItem('whichcard:wallet');
    window.location.hash = '#/settings';

    render(<App storage={storage} clock={clock} />);

    // Adjust a valuation so we can confirm it survives rejected imports
    const milesInput = screen.getByLabelText('航空哩程估值（NT$／哩）');
    await user.clear(milesInput);
    await user.type(milesInput, '0.8');

    const fileInput = screen.getByLabelText('匯入備份');

    // 1. Corrupt non-JSON file
    await user.upload(
      fileInput,
      new File(['not-json{{{'], 'broken.json', { type: 'application/json' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('JSON');
    expect(
      screen.queryByRole('dialog', { name: '確認匯入備份' }),
    ).not.toBeInTheDocument();

    // 2. Unsupported backup format version
    await user.upload(
      fileInput,
      new File(
        [
          JSON.stringify({
            version: 99,
            exportedAt: '2026-07-04T08:30:00.000Z',
            wallet: { cardIds: [], initialized: false },
            cardQualifications: {},
            ruleOverrides: {},
            customCards: [],
            valuations: {},
          }),
        ],
        'future-version.json',
        { type: 'application/json' },
      ),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('版本');
    expect(
      screen.queryByRole('dialog', { name: '確認匯入備份' }),
    ).not.toBeInTheDocument();

    // 3. Negative valuation inside otherwise valid structure
    await user.upload(
      fileInput,
      new File(
        [
          JSON.stringify({
            version: 1,
            exportedAt: '2026-07-04T08:30:00.000Z',
            wallet: { cardIds: [], initialized: true },
            cardQualifications: {},
            ruleOverrides: {},
            customCards: [],
            valuations: { miles: -1 },
          }),
        ],
        'negative-val.json',
        { type: 'application/json' },
      ),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('點數估值');

    // Existing state is completely untouched
    expect(storage.getItem('whichcard:wallet')).toBe(originalWalletSnapshot);
    expect(screen.getByLabelText('航空哩程估值（NT$／哩）')).toHaveValue(0.8);
  });

  it('passes end-to-end Taiwan checkout regressions through App UI seam (#11)', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(SAMPLE_WALLET.cardIds);
    const clock = createFixedClock('2026-12-20T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    // 1. 全聯排除與收款限制：LINE Pay / 街口支付被過濾，CUBE 集精選 2.0% 勝出且提示切換方案
    await user.click(screen.getByRole('button', { name: '全聯' }));
    const pxItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(pxItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(pxItems[0]).toHaveTextContent('2.0%');
    expect(pxItems[0]).toHaveTextContent('需切換至『集精選』方案');
    expect(pxItems[1]).toHaveTextContent('0.0%');
    expect(pxItems[1]).toHaveTextContent('非一般消費排除');

    const filterGroup = screen.getByRole('group', { name: '支付方式篩選' });
    await user.click(
      within(filterGroup).getByRole('button', { name: '街口支付' }),
    );
    expect(
      screen.queryByRole('list', { name: '推薦刷卡組合前三名' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/不支援「街口支付」/)).toBeInTheDocument();
    await user.click(within(filterGroup).getByRole('button', { name: '全部' }));

    // 2. 7-11 行動支付勝過實體卡：玉山 U Bear LINE Pay 3.0% > CUBE 集精選實體 2.0%
    const searchInput = screen.getByRole('searchbox', {
      name: '搜尋消費場景或精選商家',
    });
    await user.type(searchInput, '7-11');
    await user.click(
      within(screen.getByRole('list', { name: '搜尋建議' })).getByRole(
        'button',
        { name: /7-ELEVEN/ },
      ),
    );
    const sevenItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(sevenItems[0]).toHaveTextContent('玉山 U Bear 信用卡');
    expect(sevenItems[0]).toHaveTextContent('LINE Pay');
    expect(sevenItems[0]).toHaveTextContent('3.0%');
    expect(sevenItems[1]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(sevenItems[1]).toHaveTextContent('實體刷卡');
    expect(sevenItems[1]).toHaveTextContent('2.0%');
    expect(sevenItems[1]).toHaveTextContent('需切換至『集精選』方案');

    // 3. 大額買筆電（NT$50,000）觸發低封頂高趴卡截斷重排
    await user.click(screen.getByRole('button', { name: '網購消費' }));
    const smallOnline = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(smallOnline[0]).toHaveTextContent('永豐 SPORT 卡');
    expect(smallOnline[0]).toHaveTextContent('5.0%');

    const spendInput = screen.getByLabelText(/消費金額/);
    await user.type(spendInput, '50000');
    const laptop50k = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(laptop50k[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(laptop50k[0]).toHaveTextContent('NT$1,500');
    expect(laptop50k[1]).toHaveTextContent('匯豐 旅人御璽卡');
    expect(laptop50k[2]).toHaveTextContent('永豐 SPORT 卡');
    expect(laptop50k[2]).toHaveTextContent('NT$850');
    await user.clear(spendInput);

    // 4. 日本實體原始回饋排序＋1.5% 國外交易手續費提示（與免手續費跨境掃碼對比）
    await user.click(screen.getByRole('button', { name: '日本實體' }));
    const jpItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(jpItems[0]).toHaveTextContent('星展 eco 永續卡');
    expect(jpItems[0]).toHaveTextContent('5.0%');
    expect(jpItems[0]).toHaveTextContent('另收 1.5% 國外交易手續費');

    // 5. 哩程卡估值調整影響排名（0.4 → 0.8 後，匯豐旅人御璽卡 5.33% 逆轉登上日本實體第 1 名）
    const primaryNav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(primaryNav).getByRole('button', { name: '設定' }));
    const milesInput = screen.getByLabelText(/航空哩程估值/);
    await user.clear(milesInput);
    await user.type(milesInput, '0.8');

    await user.click(within(primaryNav).getByRole('button', { name: '查回饋' }));
    await user.click(screen.getByRole('button', { name: '日本實體' }));
    const jpHighMiles = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(jpHighMiles[0]).toHaveTextContent('匯豐 旅人御璽卡');
    expect(jpHighMiles[0]).toHaveTextContent('5.33%');
    expect(jpHighMiles[0]).toHaveTextContent('15 元/哩');

    unmount();

    // 6. 切換方案卡片並排提示（CUBE / 台新 Richart / 玉山 Unicard）
    render(
      <App
        storage={createPrepopulatedStorage([
          'cathay-cube',
          'taishin-richart',
          'esun-unicard',
        ])}
        clock={clock}
      />,
    );
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));
    const planItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(planItems[0]).toHaveTextContent('台新 Richart 卡');
    expect(planItems[0]).toHaveTextContent('需切換至『Pay 著刷』方案');
    expect(planItems[1]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(planItems[1]).toHaveTextContent('需切換至『樂饗購』方案');
    expect(planItems[2]).toHaveTextContent('玉山 Unicard');
    expect(planItems[2]).toHaveTextContent('需切換至『簡單選』方案');
  });

  it('renames hsbc-travel-signature in CardEditor while preserving per_spend_unit miles rules', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(['hsbc-travel-signature']);
    const clock = createFixedClock('2026-08-01T12:00:00Z');

    render(<App storage={storage} clock={clock} />);

    const nav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav).getByRole('button', { name: '我的卡包' }));

    const row = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('匯豐 旅人御璽卡')
      .closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: '編輯規則' }));

    const editor = screen.getByRole('form', { name: '覆寫內建卡片：匯豐 旅人御璽卡' });
    const nameInput = within(editor).getByLabelText('卡名');
    await user.clear(nameInput);
    await user.type(nameInput, '我的旅人御璽卡');
    await user.click(within(editor).getByRole('button', { name: '儲存規則覆寫' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(within(nav).getByRole('button', { name: '查回饋' }));
    const domesticList = screen.getByRole('list', { name: '推薦刷卡組合前三名' });
    expect(within(domesticList).getAllByRole('listitem')[0]).toHaveTextContent('我的旅人御璽卡');
    expect(within(domesticList).getAllByRole('listitem')[0]).toHaveTextContent('18 元/哩');

    await user.click(screen.getByRole('button', { name: '日本實體' }));
    const jpList = screen.getByRole('list', { name: '推薦刷卡組合前三名' });
    expect(within(jpList).getAllByRole('listitem')[0]).toHaveTextContent('我的旅人御璽卡');
    expect(within(jpList).getAllByRole('listitem')[0]).toHaveTextContent('15 元/哩');
  });

  it('switches pricingMode in CardEditor without leaking stale ratePercent or spendPerUnitTwd', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(['hsbc-travel-signature']);
    const clock = createFixedClock('2026-08-01T12:00:00Z');

    render(<App storage={storage} clock={clock} />);

    const nav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav).getByRole('button', { name: '我的卡包' }));

    const row = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('匯豐 旅人御璽卡')
      .closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: '編輯規則' }));

    const editor = screen.getByRole('form', { name: '覆寫內建卡片：匯豐 旅人御璽卡' });
    // Switch domestic base from per_spend_unit to percentage
    await user.selectOptions(
      within(editor).getByLabelText('國內基本計價方式'),
      'percentage',
    );
    const domesticRate = within(editor).getByLabelText('國內基本回饋 (%)');
    await user.clear(domesticRate);
    await user.type(domesticRate, '2.5');
    await user.click(within(editor).getByRole('button', { name: '儲存規則覆寫' }));

    const overrides = loadRuleOverrides(storage);
    const savedDomestic = overrides['hsbc-travel-signature']?.card.rules.find(
      (r) => r.regions?.includes('domestic'),
    );
    expect(savedDomestic?.pricingMode).toBe('percentage');
    expect(savedDomestic?.ratePercent).toBe(2.5);
    expect(savedDomestic?.spendPerUnitTwd).toBeUndefined();

    // Switch domestic back to per_spend_unit and verify ratePercent is cleared
    const updatedRow = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('匯豐 旅人御璽卡')
      .closest('li') as HTMLElement;
    await user.click(within(updatedRow).getByRole('button', { name: '編輯規則' }));

    const editor2 = screen.getByRole('form', { name: '覆寫內建卡片：匯豐 旅人御璽卡' });
    await user.selectOptions(
      within(editor2).getByLabelText('國內基本計價方式'),
      'per_spend_unit',
    );
    const spendInput = within(editor2).getByLabelText('國內每單位消費金額 (元)');
    await user.clear(spendInput);
    await user.type(spendInput, '12');
    await user.click(within(editor2).getByRole('button', { name: '儲存規則覆寫' }));

    const overrides2 = loadRuleOverrides(storage);
    const savedDomestic2 = overrides2['hsbc-travel-signature']?.card.rules.find(
      (r) => r.regions?.includes('domestic'),
    );
    expect(savedDomestic2?.pricingMode).toBe('per_spend_unit');
    expect(savedDomestic2?.spendPerUnitTwd).toBe(12);
    expect(savedDomestic2?.ratePercent).toBeUndefined();
  });

  it('preserves ALL requiredQualificationIds when overriding sinopac-sport without changing qualifications', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(['sinopac-sport']);
    const clock = createFixedClock('2026-08-01T12:00:00Z');

    render(<App storage={storage} clock={clock} />);

    const nav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav).getByRole('button', { name: '我的卡包' }));

    const row = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('永豐 SPORT 卡')
      .closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: '編輯規則' }));

    const editor = screen.getByRole('form', { name: '覆寫內建卡片：永豐 SPORT 卡' });
    await user.click(within(editor).getByRole('button', { name: '儲存規則覆寫' }));

    const overrides = loadRuleOverrides(storage);
    const mobileRule = overrides['sinopac-sport']?.card.rules.find(
      (r) => r.id === 'sport-mobile-pay',
    );
    expect(mobileRule?.requiredQualificationIds).toEqual([
      'sport-autopay',
      'sport-goal',
    ]);

    // Uncheck the 2nd qualification (sport-goal) in WalletView -> +3% mobile bonus must stop applying
    const sportRow = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('永豐 SPORT 卡')
      .closest('li') as HTMLElement;
    await user.click(
      within(sportRow).getByRole('checkbox', {
        name: /大咖 App 達成每月運動任務/,
      }),
    );

    await user.click(within(nav).getByRole('button', { name: '查回饋' }));
    const topItem = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem')[0];
    // With sport-autopay ON and sport-goal OFF, only base 0.3% + autopay 0.7% = 1.0% (NOT 4.0%!)
    expect(topItem).toHaveTextContent('1.0%');
  });

  it('clears excludedCategories and foreignTransactionFeePercent when unset in CardEditor', async () => {
    const user = userEvent.setup();
    const customCatalog: CardCatalog = {
      version: 1,
      updatedAt: '2026-06-01',
      currencies: [
        { id: 'cashback', name: '刷卡金', defaultTwdValue: 1, unitLabel: '元' },
      ],
      scenarios: [
        {
          id: 'domestic_utilities',
          label: '水電繳費',
          category: 'utilities',
          region: 'domestic',
          channel: 'online',
        },
        {
          id: 'foreign_in_person',
          label: '日本實體',
          category: 'general',
          region: 'foreign',
          channel: 'in_person',
        },
      ],
      cards: [
        {
          id: 'fee-excl-card',
          name: '測試排除卡',
          issuer: '測試銀行',
          version: 1,
          verifiedAt: '2026-06-01',
          supportedPaymentMethods: ['physical_card', 'online_card'],
          foreignTransactionFeePercent: 3,
          rules: [
            {
              id: 'fee-excl-dom',
              label: '國內基本回饋',
              layer: 'base',
              regions: ['domestic'],
              ratePercent: 2,
              currencyId: 'cashback',
              excludedCategories: ['utilities'],
            },
            {
              id: 'fee-excl-for',
              label: '海外基本回饋',
              layer: 'base',
              regions: ['foreign'],
              ratePercent: 3,
              currencyId: 'cashback',
            },
          ],
        },
      ],
    };

    const storage = createPrepopulatedStorage(['fee-excl-card']);
    const clock = createFixedClock('2026-06-15T12:00:00Z');
    render(<App storage={storage} clock={clock} catalog={customCatalog} />);

    const nav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav).getByRole('button', { name: '我的卡包' }));
    const row = within(screen.getByRole('list', { name: '卡片目錄列表' }))
      .getByText('測試排除卡')
      .closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: '編輯規則' }));

    const editor = screen.getByRole('form', { name: '覆寫內建卡片：測試排除卡' });
    await user.click(
      within(editor).getByRole('button', { name: /進階設定/ }),
    );
    await user.clear(within(editor).getByLabelText('國外交易手續費 (%)'));
    const exclusionGroup = within(editor).getByRole('group', {
      name: /非一般消費排除/,
    });
    await user.click(within(exclusionGroup).getByRole('checkbox', { name: '水電繳費' }));
    await user.click(within(editor).getByRole('button', { name: '儲存規則覆寫' }));

    const overrides = loadRuleOverrides(storage);
    const savedCard = overrides['fee-excl-card']?.card;
    expect(savedCard?.foreignTransactionFeePercent).toBeUndefined();
    const savedDom = savedCard?.rules.find((r) => r.regions?.includes('domestic'));
    expect(savedDom?.excludedCategories).toBeUndefined();

    await user.click(within(nav).getByRole('button', { name: '查回饋' }));
    await user.click(screen.getByRole('button', { name: '水電繳費' }));
    expect(
      within(screen.getByRole('list', { name: '推薦刷卡組合前三名' })).getAllByRole('listitem')[0],
    ).toHaveTextContent('2.0%');

    await user.click(screen.getByRole('button', { name: '日本實體' }));
    expect(
      within(screen.getByRole('list', { name: '推薦刷卡組合前三名' })).getAllByRole('listitem')[0],
    ).toHaveTextContent('另收 1.5% 國外交易手續費');
  });

  it('shows estimatedRewardTwd on unownedBestCombo and qualificationCardCount in backup preview dialog', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(['ctbc-linepay']);
    const clock = createFixedClock('2026-08-01T12:00:00Z');

    render(<App storage={storage} clock={clock} />);

    // Enter spend amount and toggle unownedBestCombo
    const spendInput = screen.getByLabelText('消費金額（選填）');
    await user.type(spendInput, '1000');
    await user.click(
      screen.getByRole('switch', { name: '也看看未持有卡片的目錄最佳解' }),
    );
    const unownedSection = screen.getByRole('region', {
      name: '未持有卡片目錄最佳解',
    });
    expect(unownedSection).toHaveTextContent(/NT\$\d+/);

    // Verify SettingsView backup preview includes qualificationCardCount
    const nav = screen.getByRole('navigation', { name: '主導覽' });
    await user.click(within(nav).getByRole('button', { name: '設定' }));

    const backupJson = JSON.stringify({
      version: 1,
      exportedAt: '2026-08-01T00:00:00.000Z',
      wallet: { cardIds: ['ctbc-linepay'], initialized: true },
      cardQualifications: { 'sinopac-sport': ['sport-autopay'] },
      ruleOverrides: {},
      customCards: [],
      valuations: {},
    });
    const file = new File([backupJson], 'backup.json', {
      type: 'application/json',
    });
    await user.upload(screen.getByLabelText('匯入備份'), file);

    const dialog = await screen.findByRole('dialog', { name: '確認匯入備份' });
    expect(dialog).toHaveTextContent('含資格設定卡數');
    expect(dialog).toHaveTextContent('1 張');
  });

  it('pins favorite scenarios, records recent search history across remounts, and clears history', async () => {
    const user = userEvent.setup();
    const storage = createPrepopulatedStorage(['cathay-cube', 'dbs-eco']);
    const clock = createFixedClock('2026-12-21T12:00:00Z');

    const { unmount } = render(<App storage={storage} clock={clock} />);

    // Select a merchant via search -> adds to recent search history
    const searchInput = screen.getByLabelText('搜尋消費場景或精選商家');
    await user.type(searchInput, '全聯');
    await user.click(
      within(screen.getByRole('list', { name: '搜尋建議' })).getByRole('button', {
        name: /全聯福利中心/,
      }),
    );

    const historyGroup = screen.getByRole('group', { name: '最近查詢' });
    expect(
      within(historyGroup).getByRole('button', { name: '全聯福利中心' }),
    ).toBeInTheDocument();

    // Pin the active scenario to favorites
    await user.click(
      screen.getByRole('button', { name: '釘選「全聯福利中心」至我的最愛' }),
    );
    const pinnedGroup = screen.getByRole('group', { name: '我的最愛' });
    expect(
      within(pinnedGroup).getByRole('button', { name: '全聯福利中心' }),
    ).toBeInTheDocument();

    // Remount to confirm localStorage persistence
    unmount();
    render(<App storage={storage} clock={clock} />);
    expect(
      within(screen.getByRole('group', { name: '我的最愛' })).getByRole('button', {
        name: '全聯福利中心',
      }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: '最近查詢' })).getByRole('button', {
        name: '全聯福利中心',
      }),
    ).toBeInTheDocument();

    // Clear history keeps favorites intact
    await user.click(screen.getByRole('button', { name: '清除紀錄' }));
    expect(
      screen.queryByRole('group', { name: '最近查詢' }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: '我的最愛' })).getByRole('button', {
        name: '全聯福利中心',
      }),
    ).toBeInTheDocument();
  });
});
