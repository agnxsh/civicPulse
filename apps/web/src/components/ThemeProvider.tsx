'use client';

import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'civicly_theme';

function applyThemeToDocument(mode: ThemeMode) {
  if (typeof window === 'undefined') return;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldBeDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldBeDark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', shouldBeDark ? '#0e1210' : '#fafafa');
  }
}

export function ThemeToggle() {
  const [mode, setModeState] = useState<ThemeMode>('system');

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
    const initial: ThemeMode =
      stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
    setModeState(initial);
    applyThemeToDocument(initial);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const current = (window.localStorage.getItem(STORAGE_KEY) as ThemeMode | null) || 'system';
      if (current === 'system') applyThemeToDocument('system');
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
    applyThemeToDocument(next);
  };

  const options: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
    { value: 'light', label: 'Light mode', icon: Sun },
    { value: 'dark', label: 'Dark mode', icon: Moon },
    { value: 'system', label: 'System theme', icon: Monitor },
  ];

  const cycleOrder: ThemeMode[] = ['system', 'light', 'dark'];
  const ActiveIcon = options.find((o) => o.value === mode)?.icon ?? Monitor;
  const activeLabel = options.find((o) => o.value === mode)?.label ?? 'System theme';
  const cycleTheme = () => {
    const idx = cycleOrder.indexOf(mode);
    setMode(cycleOrder[(idx + 1) % cycleOrder.length]);
  };

  return (
    <>
      {/* Compact single-tap cycler on small mobile screens so header title never truncates */}
      <button
        type="button"
        onClick={cycleTheme}
        title={`${activeLabel} (tap to switch)`}
        aria-label={`Switch theme (${activeLabel})`}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-emerald-400 sm:hidden"
      >
        <ActiveIcon className="h-4 w-4" />
      </button>

      {/* Full 3-mode pill on sm+ screens */}
      <div
        role="group"
        aria-label="Theme"
        className="hidden items-center rounded-full border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-900 sm:inline-flex"
      >
        {options.map(({ value, label, icon: Icon }) => {
          const active = mode === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setMode(value)}
              title={label}
              aria-label={label}
              aria-pressed={active}
              className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                active
                  ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
      </div>
    </>
  );
}
