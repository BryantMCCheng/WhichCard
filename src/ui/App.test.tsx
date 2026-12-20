import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFixedClock,
  createMemoryStorage,
  type CardCatalog,
} from '../domain';
import { App } from './App';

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

  it('opens on lookup view and shows ranked Top 3 payment combos when selecting spending scenarios', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createMemoryStorage()}
        clock={createFixedClock('2026-06-15T12:00:00Z')}
      />,
    );

    // Clicking '國內餐飲' computes and displays Top 3 payment combos
    await user.click(screen.getByRole('button', { name: '國內餐飲' }));

    const resultList = screen.getByRole('list', { name: '推薦刷卡組合前三名' });
    const items = within(resultList).getAllByRole('listitem');
    expect(items).toHaveLength(3);

    expect(items[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(items[0]).toHaveTextContent('實體刷卡');
    expect(items[0]).toHaveTextContent('3.3%');
    expect(items[0]).toHaveTextContent('小樹點');

    expect(items[1]).toHaveTextContent('台新 @GoGo 卡');
    expect(items[1]).toHaveTextContent('LINE Pay');
    expect(items[1]).toHaveTextContent('2.8%');
    expect(items[1]).toHaveTextContent('台新 Point');

    expect(items[2]).toHaveTextContent('玉山 Unicard');
    expect(items[2]).toHaveTextContent('Apple Pay');
    expect(items[2]).toHaveTextContent('2.0%');
    expect(items[2]).toHaveTextContent('刷卡金');

    // Switching to '網購消費' updates the Top 3 ranking
    await user.click(screen.getByRole('button', { name: '網購消費' }));
    const onlineItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(onlineItems[0]).toHaveTextContent('台新 @GoGo 卡');
    expect(onlineItems[0]).toHaveTextContent('線上刷卡');
    expect(onlineItems[0]).toHaveTextContent('3.8%');
    expect(onlineItems[0]).toHaveTextContent('台新 Point');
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
        storage={createMemoryStorage()}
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
        storage={createMemoryStorage()}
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
        storage={createMemoryStorage()}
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
        storage={createMemoryStorage()}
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
});
