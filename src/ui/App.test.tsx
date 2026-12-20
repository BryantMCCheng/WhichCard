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
});
