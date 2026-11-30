'use client';

import { useState } from 'react';
import { Hexagon, LogOut, Crown, Building2, Briefcase, ChevronDown, ChevronRight, User as UserIcon } from 'lucide-react';
import type { User } from '@/lib/constants';
import { GROUP_ORDER, itemLabel, type MenuGroup, type MenuItem } from './menu';

export const LEVEL_COLORS: Record<number, string> = {
  1: '#8b5cf6', 2: '#a78bfa', 3: '#7c3aed',
  4: '#06b6d4', 5: '#f59e0b', 6: '#10b981',
  7: '#6366f1', 8: '#0ea5e9', 9: '#f43f5e',
};

interface SidebarBodyProps {
  user: User;
  items: MenuItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onLogout: () => void;
}

/** Sidebar content, rendered in the desktop rail and in the mobile drawer. */
export default function SidebarBody({ user, items, activeId, onSelect, onLogout }: SidebarBodyProps) {
  const color = LEVEL_COLORS[user.accessLevel] ?? LEVEL_COLORS[7];
  const Avatar = user.accessLevel === 1 ? Crown : user.accessLevel === 2 ? Building2 : user.accessLevel === 9 ? Briefcase : UserIcon;
  const [collapsed, setCollapsed] = useState<Partial<Record<MenuGroup, boolean>>>({});

  const toggleGroup = (group: MenuGroup) => {
    setCollapsed((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  return (
    <>
      <div className="border-b border-[var(--color-border)] p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--color-purple-glow)] to-[var(--color-purple-dark)] text-white shadow-md">
            <Hexagon size={17} strokeWidth={2.5} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-bold leading-none tracking-tight text-[var(--color-text-primary)]">InternalX</div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-[var(--color-text-muted)]">Dropwing Groups</div>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)]/90 p-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)]"
              style={{ boxShadow: `0 0 0 1px ${color}22` }}
            >
              <Avatar size={18} style={{ color }} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--color-text-primary)]">{user.fullName}</div>
              <div className="truncate text-[11px] font-medium" style={{ color }}>{user.levelName}</div>
              {user.venture && (
                <div className="mt-0.5 truncate text-[10px] font-medium text-[var(--color-text-muted)]">{user.venture.name}</div>
              )}
            </div>
          </div>
        </div>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-3 overflow-y-auto p-3">
        {GROUP_ORDER.map((group) => {
          const groupItems = items.filter((i) => i.group === group);
          if (groupItems.length === 0) return null;
          const hasActive = groupItems.some((i) => i.id === activeId);
          const isCollapsed = Boolean(collapsed[group]) && !hasActive;

          return (
            <div key={group} className="space-y-1">
              <button
                type="button"
                onClick={() => toggleGroup(group)}
                aria-expanded={!isCollapsed}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text-primary)]"
              >
                <span className="flex items-center gap-1.5">
                  {isCollapsed ? <ChevronRight size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
                  {group}
                </span>
                <span className="rounded-full bg-[var(--color-bg-tertiary)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--color-text-muted)]">
                  {groupItems.length}
                </span>
              </button>

              {!isCollapsed && (
                <ul className="m-0 list-none space-y-0.5 p-0">
                  {groupItems.map((item) => {
                    const active = item.id === activeId;
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(item.id)}
                          aria-current={active ? 'page' : undefined}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-purple-glow)] ${
                            active
                              ? 'bg-[var(--color-purple-glow)] text-white shadow-sm'
                              : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-card-hover)] hover:text-[var(--color-text-primary)]'
                          }`}
                        >
                          <Icon size={16} strokeWidth={active ? 2.5 : 2} aria-hidden="true" className={`shrink-0 ${active ? 'text-white' : 'text-[var(--color-text-muted)]'}`} />
                          <span className="truncate">{itemLabel(item, user)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-[var(--color-border)] p-3.5">
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[13px] font-medium text-rose-500 transition-colors hover:bg-rose-500/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rose-500"
        >
          <LogOut size={16} aria-hidden="true" />
          Sign out
        </button>
      </div>
    </>
  );
}
