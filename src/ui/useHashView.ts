import { useCallback, useEffect, useState } from 'react';

export type AppView = 'lookup' | 'wallet' | 'settings';

function parseHashToView(hash: string): AppView {
  const normalized = hash.replace(/^#\/?/, '').toLowerCase();
  if (normalized === 'wallet') return 'wallet';
  if (normalized === 'settings') return 'settings';
  return 'lookup';
}

export function useHashView(): [AppView, (view: AppView) => void] {
  const [view, setViewState] = useState<AppView>(() =>
    parseHashToView(window.location.hash),
  );

  useEffect(() => {
    const handleHashChange = () => {
      setViewState(parseHashToView(window.location.hash));
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const setView = useCallback((nextView: AppView) => {
    const targetHash = `#/${nextView}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setViewState(nextView);
  }, []);

  return [view, setView];
}
