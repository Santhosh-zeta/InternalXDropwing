'use client';

import { useState } from 'react';
import { Rocket } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { SoftwareRelease } from '@/lib/types';
import { Badge, Button } from '@/components/ui';
import SoftwareShell from './SoftwareShell';
import ReleaseModal from './ReleaseModal';

export default function ReleasesView({ currentUser }: { currentUser: User }) {
  const [editingRelease, setEditingRelease] = useState<SoftwareRelease | null | 'new'>(null);

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="Releases"
      subtitle="Deployable version tags, changelog tracking, and release packages"
      resources={['releases']}
      actions={
        <Button variant="secondary" size="sm" leadingIcon={<Rocket size={15} />} onClick={() => setEditingRelease('new')}>
          New Release
        </Button>
      }
    >
      {({ selectedProjectId, releases, reloadData }) => (
        <>
          {releases.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-border)] p-12 text-center text-xs text-[var(--color-text-secondary)]">
              No releases yet. Click &quot;New Release&quot; to create your first version tag.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {releases.map((rel) => (
                <div
                  key={rel.id}
                  className="flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 hover:border-emerald-500/50 transition-all shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <Rocket size={13} /> {rel.version_name}
                    </span>
                    <Badge tone={rel.status === 'released' ? 'success' : 'info'}>
                      {rel.status.toUpperCase()}
                    </Badge>
                  </div>

                  <h3 className="mt-3 text-sm font-bold text-[var(--color-text-primary)]">
                    {rel.description || 'Target Release Bundle'}
                  </h3>

                  {rel.release_notes && (
                    <pre className="mt-3 max-h-24 overflow-y-auto rounded-lg bg-[var(--color-bg-secondary)] p-2.5 text-[11px] text-[var(--color-text-secondary)] font-mono whitespace-pre-wrap">
                      {rel.release_notes}
                    </pre>
                  )}

                  <div className="mt-4 pt-3 border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
                    <span>Target Date: {rel.release_date ? new Date(rel.release_date).toLocaleDateString() : 'TBD'}</span>
                    <button
                      type="button"
                      onClick={() => setEditingRelease(rel)}
                      className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      Edit Release →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {editingRelease && selectedProjectId && (
            <ReleaseModal
              projectId={selectedProjectId}
              release={editingRelease === 'new' ? null : editingRelease}
              onClose={() => setEditingRelease(null)}
              onSaved={reloadData}
            />
          )}
        </>
      )}
    </SoftwareShell>
  );
}
