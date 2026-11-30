'use client';

import { useState } from 'react';
import { Plus, Zap } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { SoftwareEpic } from '@/lib/types';
import { Badge, Button } from '@/components/ui';
import SoftwareShell from './SoftwareShell';
import PrdModal from './PrdModal';
import { PRIORITY_TONES } from './constants';

export default function RequirementsPrdView({ currentUser }: { currentUser: User }) {
  const [editingEpic, setEditingEpic] = useState<SoftwareEpic | null | 'new'>(null);

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="PRDs & Epics"
      subtitle="Requirement engineering, user journeys, architecture design & acceptance criteria"
      resources={['epics']}
      actions={
        <Button variant="secondary" size="sm" leadingIcon={<Plus size={15} />} onClick={() => setEditingEpic('new')}>
          New Epic / PRD
        </Button>
      }
    >
      {({ selectedProjectId, epics, reloadData }) => (
        <>
          {epics.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-border)] p-12 text-center text-xs text-[var(--color-text-secondary)]">
              No specifications or epics documented yet. Click &quot;New Epic / PRD&quot; to draft your first PRD.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {epics.map((epic) => (
                <div
                  key={epic.id}
                  className="flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 hover:border-purple-500/50 transition-all shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 rounded-md bg-purple-500/10 px-2.5 py-1 text-xs font-bold text-purple-600 dark:text-purple-400">
                      <Zap size={13} /> {epic.key}
                    </span>
                    <Badge tone={PRIORITY_TONES[epic.priority]}>{epic.status.toUpperCase()}</Badge>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[var(--color-text-primary)]">{epic.title}</h3>
                  <p className="mt-1 text-xs text-[var(--color-text-secondary)] line-clamp-2">
                    {epic.summary || 'No summary provided.'}
                  </p>

                  <div className="mt-4 pt-3 border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
                    <span>Progress: <strong>{epic.completed_issues}</strong> / {epic.total_issues} issues</span>
                    <span>Points: <strong>{epic.completed_points}</strong> / {epic.total_points} pts</span>
                    <button
                      type="button"
                      onClick={() => setEditingEpic(epic)}
                      className="font-semibold text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      View PRD →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {editingEpic && selectedProjectId && (
            <PrdModal
              projectId={selectedProjectId}
              epic={editingEpic === 'new' ? null : editingEpic}
              onClose={() => setEditingEpic(null)}
              onSaved={reloadData}
            />
          )}
        </>
      )}
    </SoftwareShell>
  );
}
