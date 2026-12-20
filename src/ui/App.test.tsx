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

  it('supports fuzzy Chinese/English alias search (711, 小七, px, jp) and 1-tap high-frequency quick shortcuts', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createMemoryStorage()}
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
    expect(sevenItems[0]).toHaveTextContent('玉山 Unicard');
    expect(sevenItems[0]).toHaveTextContent('LINE Pay');
    expect(sevenItems[0]).toHaveTextContent('3.5%');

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
    expect(jpItems[0]).toHaveTextContent('台北富邦 J 卡');
    expect(jpItems[0]).toHaveTextContent('3.5%');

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
        storage={createMemoryStorage()}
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
    expect(diningItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(diningItems[0]).toHaveTextContent('3.3%');
  });

  it('filters results live via Payment Method quick filter pills', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createMemoryStorage()}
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
    expect(linePayItems).toHaveLength(3);
    for (const item of linePayItems) {
      expect(item).toHaveTextContent('LINE Pay');
    }
    expect(linePayItems[0]).toHaveTextContent('台新 @GoGo 卡');
    expect(linePayItems[0]).toHaveTextContent('2.8%');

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
    expect(physicalItems[0]).toHaveTextContent('3.3%');

    // Reset to 全部
    await user.click(within(filterGroup).getByRole('button', { name: '全部' }));
    const allItems = within(
      screen.getByRole('list', { name: '推薦刷卡組合前三名' }),
    ).getAllByRole('listitem');
    expect(allItems[0]).toHaveTextContent('國泰世華 CUBE 卡');
    expect(allItems[1]).toHaveTextContent('台新 @GoGo 卡');
    expect(allItems[1]).toHaveTextContent('LINE Pay');
  });

  it('surfaces Merchant Payment Acceptance restrictions and General Spend Exclusion in LookupView', async () => {
    const user = userEvent.setup();
    render(
      <App
        storage={createMemoryStorage()}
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
});
