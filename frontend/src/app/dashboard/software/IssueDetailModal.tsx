'use client';

import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  CheckSquare, Bug, Bookmark, Zap, X, Layers, Send, Link2, Trash2, Clock, Plus
} from 'lucide-react';
import type {
  SoftwareIssue, Priority, TaskStatus, IssueType, TaskComment, TeamMember,
  SoftwareSprint, SoftwareEpic, SoftwareRelease, IssueLink, IssueSubtask, IssueLinkType
} from '@/lib/types';
import {
  updateSoftwareIssue, deleteSoftwareIssue, getIssueComments, addIssueComment,
  getIssueLinks, addIssueLink, deleteIssueLink, getIssueSubtasks, createIssueSubtask, errMsg
} from '@/lib/api';
import { Button, Badge, type BadgeTone } from '@/components/ui';

interface Props {
  issue: SoftwareIssue;
  members: TeamMember[];
  sprints: SoftwareSprint[];
  epics: SoftwareEpic[];
  releases: SoftwareRelease[];
  allIssues: SoftwareIssue[];
  canDelete?: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

const TYPE_CONFIG: Record<IssueType, { label: string; icon: typeof CheckSquare; color: string }> = {
  epic: { label: 'Epic', icon: Zap, color: '#a855f7' },
  story: { label: 'Story', icon: Bookmark, color: '#10b981' },
  task: { label: 'Task', icon: CheckSquare, color: '#0ea5e9' },
  bug: { label: 'Bug', icon: Bug, color: '#ef4444' },
  subtask: { label: 'Sub-task', icon: Layers, color: '#6366f1' },
};

const PRIORITY_TONES: Record<Priority, BadgeTone> = {
  low: 'success',
  medium: 'info',
  high: 'warning',
  urgent: 'danger',
};

const LINK_LABELS: Record<IssueLinkType, string> = {
  blocks: 'Blocks',
  is_blocked_by: 'Is Blocked By',
  relates_to: 'Relates To',
  duplicates: 'Duplicates',
};

export default function IssueDetailModal({
  issue, members, sprints, epics, releases, allIssues, canDelete, onClose, onUpdated
}: Props) {
  const [title, setTitle] = useState(issue.title);
  const [description, setDescription] = useState(issue.description || '');
  const [status, setStatus] = useState<TaskStatus>(issue.status);
  const [priority, setPriority] = useState<Priority>(issue.priority);
  const [issueType, setIssueType] = useState<IssueType>(issue.issue_type);
  const [storyPoints, setStoryPoints] = useState<number | string>(issue.story_points ?? '');
  const [assignedTo, setAssignedTo] = useState<number | string>(issue.assigned_to ?? '');
  const [sprintId, setSprintId] = useState<number | string>(issue.sprint_id ?? '');
  const [epicId, setEpicId] = useState<number | string>(issue.epic_id ?? '');
  const [releaseId, setReleaseId] = useState<number | string>(issue.release_id ?? '');
  const [estimateHours, setEstimateHours] = useState<number | string>(issue.estimate_hours ?? '');
  const [timeSpentHours, setTimeSpentHours] = useState<number | string>(issue.time_spent_hours ?? '');
  const [environment, setEnvironment] = useState(issue.environment || 'production');
  const [stepsToReproduce, setStepsToReproduce] = useState(issue.steps_to_reproduce || '');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState(issue.acceptance_criteria || '');
  const [resolution, setResolution] = useState(issue.resolution || 'unresolved');
  const [saving, setSaving] = useState(false);

  // Sub-tabs: details | subtasks | links | comments
  const [activeTab, setActiveTab] = useState<'details' | 'subtasks' | 'links' | 'comments'>('details');

  // Comments
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [newComment, setNewComment] = useState('');

  // Subtasks
  const [subtasks, setSubtasks] = useState<IssueSubtask[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  // Links
  const [links, setLinks] = useState<IssueLink[]>([]);
  const [linkType, setLinkType] = useState<IssueLinkType>('relates_to');
  const [linkTargetId, setLinkTargetId] = useState<string>('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let ignore = false;
    Promise.all([
      getIssueComments(issue.id).catch(() => ({ data: [] })),
      getIssueSubtasks(issue.id).catch(() => ({ data: [] })),
      getIssueLinks(issue.id).catch(() => ({ data: [] })),
    ]).then(([cRes, sRes, lRes]) => {
      if (ignore) return;
      setComments(cRes.data || []);
      setSubtasks(sRes.data || []);
      setLinks(lRes.data || []);
    });
    return () => {
      ignore = true;
    };
  }, [issue.id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSoftwareIssue(issue.id, {
        title,
        description,
        status,
        priority,
        issue_type: issueType,
        story_points: storyPoints === '' ? null : Number(storyPoints),
        assigned_to: assignedTo === '' ? null : Number(assignedTo),
        sprint_id: sprintId === '' ? null : Number(sprintId),
        epic_id: epicId === '' ? null : Number(epicId),
        release_id: releaseId === '' ? null : Number(releaseId),
        estimate_hours: estimateHours === '' ? null : Number(estimateHours),
        time_spent_hours: timeSpentHours === '' ? null : Number(timeSpentHours),
        environment,
        steps_to_reproduce: stepsToReproduce,
        acceptance_criteria: acceptanceCriteria,
        resolution: status === 'completed' && resolution === 'unresolved' ? 'fixed' : resolution,
      });
      toast.success('Issue updated');
      onUpdated();
      onClose();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to update issue'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteSoftwareIssue(issue.id);
      toast.success('Issue deleted');
      onUpdated();
      onClose();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to delete issue'));
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    try {
      await addIssueComment(issue.id, { content: newComment.trim() });
      setNewComment('');
      const refreshed = await getIssueComments(issue.id);
      setComments(refreshed.data || []);
      toast.success('Comment added');
    } catch (err) {
      toast.error(errMsg(err, 'Failed to post comment'));
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;
    try {
      await createIssueSubtask(issue.id, { title: newSubtaskTitle.trim() });
      setNewSubtaskTitle('');
      const refreshed = await getIssueSubtasks(issue.id);
      setSubtasks(refreshed.data || []);
      onUpdated();
      toast.success('Subtask added');
    } catch (err) {
      toast.error(errMsg(err, 'Failed to add subtask'));
    }
  };

  const handleToggleSubtask = async (sub: IssueSubtask) => {
    const nextStatus: TaskStatus = sub.status === 'completed' ? 'pending' : 'completed';
    setSubtasks((prev) => prev.map((s) => (s.id === sub.id ? { ...s, status: nextStatus } : s)));
    try {
      await updateSoftwareIssue(sub.id, { status: nextStatus });
      onUpdated();
    } catch {
      toast.error('Failed to update subtask');
    }
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkTargetId) return;
    try {
      await addIssueLink(issue.id, { target_task_id: Number(linkTargetId), link_type: linkType });
      setLinkTargetId('');
      const refreshed = await getIssueLinks(issue.id);
      setLinks(refreshed.data || []);
      toast.success('Issue linked');
    } catch (err) {
      toast.error(errMsg(err, 'Failed to link issue'));
    }
  };

  const handleRemoveLink = async (linkId: number) => {
    try {
      await deleteIssueLink(issue.id, linkId);
      setLinks((prev) => prev.filter((l) => l.id !== linkId));
    } catch {
      toast.error('Failed to remove link');
    }
  };

  const TypeIcon = TYPE_CONFIG[issueType]?.icon || CheckSquare;
  const est = Number(estimateHours) || 0;
  const spent = Number(timeSpentHours) || 0;
  const timePct = est > 0 ? Math.min(100, Math.round((spent / est) * 100)) : 0;
  const linkableIssues = allIssues.filter((i) => i.id !== issue.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3 sm:px-6 sm:py-4 bg-[var(--color-bg-secondary)]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold"
              style={{
                backgroundColor: `${TYPE_CONFIG[issueType]?.color}15`,
                color: TYPE_CONFIG[issueType]?.color,
              }}
            >
              <TypeIcon size={14} />
              {issue.issue_key || `${TYPE_CONFIG[issueType]?.label}-${issue.id}`}
            </span>
            <Badge tone={PRIORITY_TONES[priority]}>{priority.toUpperCase()}</Badge>
            {issue.epic_title && (
              <span className="rounded bg-purple-500/10 px-2 py-0.5 text-xs font-medium text-purple-600 dark:text-purple-400">
                ⚡ {issue.epic_key || issue.epic_title}
              </span>
            )}
            {issue.sprint_name && (
              <span className="rounded bg-cyan-500/10 px-2 py-0.5 text-xs font-medium text-cyan-600 dark:text-cyan-400">
                🏃 {issue.sprint_name}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canDelete && (
              <button
                type="button"
                onClick={handleDelete}
                title="Delete issue"
                className="rounded-lg p-1.5 text-red-500 hover:bg-red-500/10"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-card)] hover:text-[var(--color-text-primary)]"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex flex-1 overflow-y-auto flex-col md:flex-row">
          {/* Main Left Pane */}
          <div className="flex-1 p-4 sm:p-6 flex flex-col gap-5 md:border-r border-[var(--color-border)]">
            <div>
              <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3.5 py-2 text-base font-semibold text-[var(--color-text-primary)] focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {/* Sub-tabs */}
            <div className="flex flex-wrap border-b border-[var(--color-border)] gap-4">
              {[
                { id: 'details', label: 'Details & Specs' },
                { id: 'subtasks', label: `Subtasks (${subtasks.length})` },
                { id: 'links', label: `Linked Issues (${links.length})` },
                { id: 'comments', label: `Discussion (${comments.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as typeof activeTab)}
                  className={`pb-2 text-xs font-semibold border-b-2 transition-colors ${
                    activeTab === t.id
                      ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
                      : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeTab === 'details' && (
              <div className="flex flex-col gap-4">
                <div>
                  <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Description</label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Context, problem statement, technical summary..."
                    className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-sm text-[var(--color-text-primary)] focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                {issueType === 'story' && (
                  <div>
                    <label className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Bookmark size={14} /> Acceptance Criteria (Gherkin / Checklist)
                    </label>
                    <textarea
                      rows={3}
                      value={acceptanceCriteria}
                      onChange={(e) => setAcceptanceCriteria(e.target.value)}
                      placeholder="Given [context] When [action] Then [outcome]..."
                      className="mt-1 w-full rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-[var(--color-text-primary)] focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                )}

                {issueType === 'bug' && (
                  <div className="flex flex-col gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-4">
                    <label className="text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                      <Bug size={14} /> Steps to Reproduce & Defect Details
                    </label>
                    <textarea
                      rows={3}
                      value={stepsToReproduce}
                      onChange={(e) => setStepsToReproduce(e.target.value)}
                      placeholder="1. Navigate to /login&#10;2. Submit invalid token&#10;3. Observe crash..."
                      className="w-full rounded-lg border border-red-500/20 bg-[var(--color-bg-card)] p-2.5 text-sm text-[var(--color-text-primary)] focus:border-red-500 focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-medium text-[var(--color-text-secondary)]">Target Environment</label>
                        <select
                          value={environment}
                          onChange={(e) => setEnvironment(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                        >
                          <option value="production">Production</option>
                          <option value="staging">Staging</option>
                          <option value="qa">QA Testing</option>
                          <option value="dev">Local Dev</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-[var(--color-text-secondary)]">Resolution</label>
                        <select
                          value={resolution}
                          onChange={(e) => setResolution(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                        >
                          <option value="unresolved">Unresolved</option>
                          <option value="fixed">Fixed</option>
                          <option value="wont_fix">Won&apos;t Fix</option>
                          <option value="duplicate">Duplicate</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'subtasks' && (
              <div className="flex flex-col gap-3">
                <form onSubmit={handleAddSubtask} className="flex gap-2">
                  <input
                    type="text"
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    placeholder="Add a subtask..."
                    className="flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500 focus:outline-none"
                  />
                  <Button type="submit" variant="primary" size="sm" leadingIcon={<Plus size={14} />}>
                    Add
                  </Button>
                </form>

                {subtasks.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-secondary)] italic py-4 text-center">
                    No subtasks yet. Break this issue down into actionable engineering subtasks.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {subtasks.map((sub) => (
                      <label
                        key={sub.id}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs hover:border-cyan-500/50"
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={sub.status === 'completed'}
                            onChange={() => void handleToggleSubtask(sub)}
                            className="h-4 w-4 rounded accent-cyan-500"
                          />
                          <span className="font-bold text-[var(--color-text-secondary)]">{sub.issue_key}</span>
                          <span className={sub.status === 'completed' ? 'line-through text-[var(--color-text-secondary)]' : 'font-medium text-[var(--color-text-primary)]'}>
                            {sub.title}
                          </span>
                        </div>
                        <Badge tone={sub.status === 'completed' ? 'success' : 'info'}>{sub.status}</Badge>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'links' && (
              <div className="flex flex-col gap-3">
                <form onSubmit={handleAddLink} className="flex flex-wrap gap-2">
                  <select
                    value={linkType}
                    onChange={(e) => setLinkType(e.target.value as IssueLinkType)}
                    className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
                  >
                    <option value="blocks">Blocks</option>
                    <option value="is_blocked_by">Is Blocked By</option>
                    <option value="relates_to">Relates To</option>
                    <option value="duplicates">Duplicates</option>
                  </select>
                  <select
                    value={linkTargetId}
                    onChange={(e) => setLinkTargetId(e.target.value)}
                    className="flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
                  >
                    <option value="">Select target issue...</option>
                    {linkableIssues.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.issue_key || `FEN-${i.id}`} — {i.title}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" variant="primary" size="sm" leadingIcon={<Link2 size={14} />}>
                    Link
                  </Button>
                </form>

                {links.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-secondary)] italic py-4 text-center">
                    No linked dependencies yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {links.map((l) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Badge tone={l.link_type === 'blocks' || l.link_type === 'is_blocked_by' ? 'warning' : 'info'}>
                            {LINK_LABELS[l.link_type]}
                          </Badge>
                          <span className="font-bold text-[var(--color-text-secondary)]">{l.target_key}</span>
                          <span className="text-[var(--color-text-primary)]">{l.target_title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveLink(l.id)}
                          className="text-[var(--color-text-secondary)] hover:text-red-500"
                          title="Remove link"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'comments' && (
              <div className="flex flex-col gap-4 flex-1">
                <div className="flex flex-col gap-3 max-h-[300px] overflow-y-auto pr-1">
                  {comments.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-secondary)] italic text-center py-6">
                      No comments yet. Start the technical discussion below.
                    </p>
                  ) : (
                    comments.map((c) => (
                      <div key={c.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs">
                        <div className="flex items-center justify-between font-semibold text-[var(--color-text-primary)]">
                          <span>{c.author_name}</span>
                          <span className="text-[10px] text-[var(--color-text-secondary)] font-normal">
                            {new Date(c.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-[var(--color-text-primary)] whitespace-pre-wrap">{c.content}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleAddComment} className="flex gap-2 mt-auto">
                  <input
                    type="text"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Write a comment or mention @teammate..."
                    className="flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500 focus:outline-none"
                  />
                  <Button type="submit" variant="primary" size="sm" leadingIcon={<Send size={14} />}>
                    Post
                  </Button>
                </form>
              </div>
            )}
          </div>

          {/* Right Sidebar Controls */}
          <div className="w-full md:w-76 p-4 sm:p-6 flex flex-col gap-4 bg-[var(--color-bg-secondary)]/50 border-t md:border-t-0 border-[var(--color-border)]">
            <div>
              <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3 py-2 text-xs font-semibold text-[var(--color-text-primary)] focus:border-cyan-500"
              >
                <option value="pending">To Do / Pending</option>
                <option value="in-progress">In Progress</option>
                <option value="completed">Completed / Done</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Assignee</label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500"
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Type</label>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value as IssueType)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500"
                >
                  <option value="story">Story</option>
                  <option value="task">Task</option>
                  <option value="bug">Bug</option>
                  <option value="epic">Epic</option>
                  <option value="subtask">Subtask</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Story Points</label>
                <select
                  value={storyPoints}
                  onChange={(e) => setStoryPoints(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500"
                >
                  <option value="">None</option>
                  <option value="1">1 pt</option>
                  <option value="2">2 pts</option>
                  <option value="3">3 pts</option>
                  <option value="5">5 pts</option>
                  <option value="8">8 pts</option>
                  <option value="13">13 pts</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Sprint</label>
                <select
                  value={sprintId}
                  onChange={(e) => setSprintId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500"
                >
                  <option value="">Backlog</option>
                  {sprints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Epic Link</label>
                <select
                  value={epicId}
                  onChange={(e) => setEpicId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500"
                >
                  <option value="">None</option>
                  {epics.map((ep) => (
                    <option key={ep.id} value={ep.id}>
                      {ep.key} — {ep.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Fix Version</label>
                <select
                  value={releaseId}
                  onChange={(e) => setReleaseId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500"
                >
                  <option value="">Unscheduled</option>
                  {releases.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.version_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Time Tracking */}
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-text-secondary)]">
                <span className="flex items-center gap-1"><Clock size={12} /> Time Tracking</span>
                {est > 0 && <span className="text-cyan-500">{timePct}%</span>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[var(--color-text-secondary)]">Estimate (h)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={estimateHours}
                    onChange={(e) => setEstimateHours(e.target.value)}
                    placeholder="0"
                    className="mt-0.5 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--color-text-secondary)]">Logged (h)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={timeSpentHours}
                    onChange={(e) => setTimeSpentHours(e.target.value)}
                    placeholder="0"
                    className="mt-0.5 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
                  />
                </div>
              </div>
              {est > 0 && (
                <div className="h-1.5 w-full rounded-full bg-[var(--color-border)] overflow-hidden">
                  <div className="h-full bg-cyan-500 transition-all" style={{ width: `${timePct}%` }} />
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[var(--color-border)] text-xs text-[var(--color-text-secondary)] flex flex-col gap-1">
              <div><strong>Project:</strong> {issue.project_name || 'Fenixa Core'}</div>
              <div><strong>Created:</strong> {new Date(issue.created_at).toLocaleDateString()}</div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-[var(--color-border)] px-6 py-3.5 bg-[var(--color-bg-secondary)]">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>
    </div>
  );
}
