'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useTheme, type ThemeId } from '@/lib/theme';

function ThemeIcon({ id, accent }: { id: ThemeId; accent: string }) {
  if (id === 'light' || id === 'paper') return <Sun size={14} className="text-amber-500" aria-hidden="true" />;
  if (id === 'system') return <Monitor size={14} className="text-[var(--color-text-secondary)]" aria-hidden="true" />;
  if (id === 'dark') return <Moon size={14} style={{ color: accent }} aria-hidden="true" />;
  return <Palette size={14} style={{ color: accent }} aria-hidden="true" />;
}

export default function ThemeSwitcher() {
  const { theme, setTheme, currentMeta, themes } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Switch theme (current: ${currentMeta.label})`}
        title={`Theme: ${currentMeta.label}`}
        className="flex h-9 items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 text-xs font-semibold text-[var(--color-text-secondary)] transition-colors hover:border-[var(--color-border-hover)] hover:text-[var(--color-text-primary)]"
      >
        <ThemeIcon id={theme} accent={currentMeta.accent} />
        <span className="hidden sm:inline">{currentMeta.label}</span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Choose app theme"
          className="absolute right-0 z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-2 shadow-2xl"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
            <span>App Themes</span>
            <span>{themes.length}</span>
          </div>
          <div className="flex max-h-80 flex-col gap-1 overflow-y-auto pr-0.5">
            {themes.map((item) => {
              const active = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    setTheme(item.id);
                    setOpen(false);
                  }}
                  className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)] font-semibold'
                      : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)]"
                      style={{ background: item.bg }}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.accent }} />
                    </span>
                    <div>
                      <div className="leading-tight">{item.label}</div>
                      <div className="text-[10px] text-[var(--color-text-muted)]">{item.description}</div>
                    </div>
                  </div>
                  {active && <Check size={14} className="shrink-0 text-[var(--color-purple-glow)]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
