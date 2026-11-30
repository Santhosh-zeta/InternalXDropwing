'use client';

import { useCallback, useEffect, useState } from 'react';

export type ThemeId =
  | 'dark'
  | 'light'
  | 'paper'
  | 'fenixa'
  | 'midnight'
  | 'ocean'
  | 'emerald'
  | 'sunset'
  | 'rose'
  | 'nord'
  | 'system';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  description: string;
  bg: string;
  surface: string;
  accent: string;
  isDark: boolean;
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'dark',
    label: 'Obsidian Dark',
    description: 'High-contrast pure black with violet glow',
    bg: '#000000',
    surface: '#0a0a0a',
    accent: '#8b5cf6',
    isDark: true,
  },
  {
    id: 'light',
    label: 'Daylight',
    description: 'Crisp white surfaces for bright environments',
    bg: '#ffffff',
    surface: '#fafafa',
    accent: '#8b5cf6',
    isDark: false,
  },
  {
    id: 'fenixa',
    label: 'Fenixa Cyber',
    description: 'Deep slate & electric cyan for engineering',
    bg: '#040b14',
    surface: '#0b1626',
    accent: '#06b6d4',
    isDark: true,
  },
  {
    id: 'midnight',
    label: 'Midnight Indigo',
    description: 'Cool twilight navy with indigo accents',
    bg: '#0b1020',
    surface: '#121930',
    accent: '#6366f1',
    isDark: true,
  },
  {
    id: 'emerald',
    label: 'Forest Terminal',
    description: 'Deep pine console with emerald highlights',
    bg: '#05120d',
    surface: '#0b1d16',
    accent: '#10b981',
    isDark: true,
  },
  {
    id: 'sunset',
    label: 'Warm Amber',
    description: 'Charcoal plum with warm amber glow',
    bg: '#120d11',
    surface: '#1c151a',
    accent: '#f59e0b',
    isDark: true,
  },
  {
    id: 'ocean',
    label: 'Oceanic Slate',
    description: 'Deep sea navy with crisp sky-blue accents',
    bg: '#06131f',
    surface: '#0c1d2e',
    accent: '#0ea5e9',
    isDark: true,
  },
  {
    id: 'rose',
    label: 'Crimson Velvet',
    description: 'Deep burgundy charcoal with rose highlights',
    bg: '#14080e',
    surface: '#1e0e16',
    accent: '#f43f5e',
    isDark: true,
  },
  {
    id: 'nord',
    label: 'Nordic Frost',
    description: 'Cool Nordic slate with frost-cyan clarity',
    bg: '#1e2430',
    surface: '#262e3d',
    accent: '#38bdf8',
    isDark: true,
  },
  {
    id: 'paper',
    label: 'Warm Paper',
    description: 'Soft ivory paper surfaces with royal violet ink',
    bg: '#f8f6f1',
    surface: '#ffffff',
    accent: '#7c3aed',
    isDark: false,
  },
  {
    id: 'system',
    label: 'System Auto',
    description: 'Matches your OS light or dark preference',
    bg: 'linear-gradient(135deg, #0a0a0a 50%, #ffffff 50%)',
    surface: '#171717',
    accent: '#8b5cf6',
    isDark: true,
  },
];

export const VALID_THEMES = new Set<ThemeId>(THEMES.map((t) => t.id));
export const THEME_STORAGE_KEY = 'internalx_theme';
const THEME_EVENT = 'ix:theme-change';

export function resolveEffectiveTheme(id: ThemeId): Exclude<ThemeId, 'system'> {
  if (id !== 'system') return id;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

export function getStoredTheme(): ThemeId {
  if (typeof window === 'undefined') return 'dark';
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    if (raw && VALID_THEMES.has(raw)) return raw;
  } catch {
    /* private mode */
  }
  return 'dark';
}

export function applyTheme(next: ThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    /* private mode */
  }
  document.documentElement.setAttribute('data-theme', resolveEffectiveTheme(next));
  window.dispatchEvent(new CustomEvent<ThemeId>(THEME_EVENT, { detail: next }));
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeId>(() => getStoredTheme());

  useEffect(() => {
    const onThemeChange = (e: Event) => {
      const detail = (e as CustomEvent<ThemeId>).detail;
      if (detail && VALID_THEMES.has(detail)) setThemeState(detail);
    };
    window.addEventListener(THEME_EVENT, onThemeChange);

    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    const onMediaChange = () => {
      if (getStoredTheme() === 'system') {
        document.documentElement.setAttribute('data-theme', resolveEffectiveTheme('system'));
      }
    };
    mq?.addEventListener?.('change', onMediaChange);

    return () => {
      window.removeEventListener(THEME_EVENT, onThemeChange);
      mq?.removeEventListener?.('change', onMediaChange);
    };
  }, []);

  const setTheme = useCallback((next: ThemeId) => {
    setThemeState(next);
    applyTheme(next);
  }, []);

  const currentMeta = THEMES.find((t) => t.id === theme) ?? THEMES[0];
  return { theme, setTheme, currentMeta, themes: THEMES };
}
