import { Bookmark, Bug, CheckSquare, Layers, Zap } from 'lucide-react';
import type { BadgeTone } from '@/components/ui';
import type { IssueType, Priority, TaskStatus } from '@/lib/types';

export const TYPE_ICONS: Record<IssueType, typeof CheckSquare> = {
  epic: Zap,
  story: Bookmark,
  task: CheckSquare,
  bug: Bug,
  subtask: Layers,
};

export const TYPE_COLORS: Record<IssueType, string> = {
  epic: '#a855f7',
  story: '#10b981',
  task: '#0ea5e9',
  bug: '#ef4444',
  subtask: '#6366f1',
};

export const PRIORITY_TONES: Record<Priority, BadgeTone> = {
  low: 'success',
  medium: 'info',
  high: 'warning',
  urgent: 'danger',
};

export const BOARD_COLUMNS: { id: TaskStatus; label: string; color: string }[] = [
  { id: 'pending', label: 'To Do / Backlog', color: '#8b5cf6' },
  { id: 'in-progress', label: 'In Progress / Dev', color: '#0ea5e9' },
  { id: 'completed', label: 'Completed / Shipped', color: '#10b981' },
];
