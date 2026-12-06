import React, { useState } from 'react';
import type { ProjectRow } from '../../types/database';
import {
  X,
  FolderPlus,
  FolderOpen,
  Edit3,
  Archive,
  ArchiveRestore,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Check,
} from 'lucide-react';

interface ProjectManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectRow[];
  activeProjectId: string | null;
  busy: boolean;
  onSelectProject: (projectId: string) => Promise<void>;
  onCreateProject: (name: string, description: string, template: 'demo' | 'blank') => Promise<void>;
  onUpdateProject: (
    projectId: string,
    updates: { name?: string; description?: string | null; is_archived?: boolean }
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

export const ProjectManagerModal: React.FC<ProjectManagerModalProps> = ({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  busy,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
}) => {
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [template, setTemplate] = useState<'demo' | 'blank'>('demo');
  const [showArchived, setShowArchived] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  if (!isOpen) return null;

  const visibleProjects = showArchived
    ? projects
    : projects.filter((p) => !p.is_archived || p.id === activeProjectId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!newName.trim()) {
      setFeedback({ type: 'error', text: 'Please enter a project name.' });
      return;
    }

    setActionBusy(true);
    try {
      await onCreateProject(newName.trim(), newDesc.trim(), template);
      setNewName('');
      setNewDesc('');
      setFeedback({ type: 'success', text: 'Project created and opened.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create project.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveEdit = async (projectId: string) => {
    setFeedback(null);
    if (!editName.trim()) {
      setFeedback({ type: 'error', text: 'Project name cannot be empty.' });
      return;
    }

    setActionBusy(true);
    try {
      await onUpdateProject(projectId, {
        name: editName.trim(),
        description: editDesc.trim() || null,
      });
      setEditingId(null);
      setFeedback({ type: 'success', text: 'Project details updated.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update project.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleArchive = async (project: ProjectRow) => {
    setFeedback(null);
    setActionBusy(true);
    try {
      await onUpdateProject(project.id, { is_archived: !project.is_archived });
      setFeedback({
        type: 'success',
        text: project.is_archived ? 'Project restored from archive.' : 'Project archived.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update archive status.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async (projectId: string) => {
    setFeedback(null);
    setActionBusy(true);
    try {
      await onDeleteProject(projectId);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: 'Project deleted.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete project.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSwitch = async (projectId: string) => {
    setFeedback(null);
    setActionBusy(true);
    try {
      await onSelectProject(projectId);
      onClose();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to switch project.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const disabled = busy || actionBusy;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 font-mono">
      <div className="bg-surface-container-low border border-outline-variant/50 rounded-xl p-6 max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex justify-between items-center border-b border-outline-variant/30 pb-3 shrink-0">
          <div className="flex items-center gap-2 text-secondary-fixed">
            <FolderOpen className="w-5 h-5" />
            <h3 className="text-base font-bold uppercase tracking-wider text-on-surface">
              EV Chassis Projects
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-on-surface-variant hover:text-on-surface cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div
            className={`p-3 rounded-lg border text-xs font-sans flex items-center justify-between gap-2 shrink-0 ${
              feedback.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                : 'bg-error-container/50 border-error/50 text-on-error-container'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-on-surface-variant hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Create New Project Form */}
        <form
          onSubmit={handleCreate}
          className="bg-surface-container p-4 rounded-xl border border-outline-variant/30 space-y-3 text-xs shrink-0"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-secondary-fixed flex items-center gap-1.5">
              <FolderPlus className="w-4 h-4" /> Create New Project
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Project Name (e.g. EV Sedan Rev B)"
              disabled={disabled}
              className="bg-surface-container-highest text-on-surface px-3 py-2 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Optional notes / target specs"
              disabled={disabled}
              className="bg-surface-container-highest text-on-surface px-3 py-2 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[11px] text-on-surface-variant">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="proj-template"
                  checked={template === 'demo'}
                  onChange={() => setTemplate('demo')}
                  className="accent-secondary-fixed"
                />
                <span>Demo EV Baseline</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="proj-template"
                  checked={template === 'blank'}
                  onChange={() => setTemplate('blank')}
                  className="accent-secondary-fixed"
                />
                <span>Blank Chassis</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={disabled}
              className="px-4 py-2 bg-secondary-container text-on-secondary-container font-bold rounded-lg hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5" /> Create Project
            </button>
          </div>
        </form>

        {/* Saved Projects List */}
        <div className="flex-1 min-h-0 flex flex-col space-y-2.5">
          <div className="flex items-center justify-between text-xs shrink-0">
            <span className="font-bold text-on-surface">
              Saved Projects ({visibleProjects.length})
            </span>
            <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="accent-secondary-fixed"
              />
              <span>Show Archived</span>
            </label>
          </div>

          <div className="overflow-y-auto space-y-2 pr-1">
            {visibleProjects.length === 0 ? (
              <div className="bg-surface-container p-6 rounded-lg border border-dashed border-outline-variant/40 text-center text-xs text-on-surface-variant font-sans">
                No saved projects found. Create your first EV chassis project above.
              </div>
            ) : (
              visibleProjects.map((project) => {
                const isActive = project.id === activeProjectId;
                const isEditing = editingId === project.id;
                const isDeleting = confirmDeleteId === project.id;

                return (
                  <div
                    key={project.id}
                    className={`p-3.5 rounded-lg border text-xs transition-colors ${
                      isActive
                        ? 'bg-cyan-950/35 border-cyan-400/70'
                        : 'bg-surface-container border-outline-variant/30'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            disabled={disabled}
                            className="bg-surface-container-highest text-on-surface px-2.5 py-1.5 rounded border border-cyan-400 outline-none"
                          />
                          <input
                            type="text"
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            placeholder="Project description"
                            disabled={disabled}
                            className="bg-surface-container-highest text-on-surface px-2.5 py-1.5 rounded border border-outline-variant/40 outline-none"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 bg-surface-container-highest text-on-surface rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEdit(project.id)}
                            disabled={disabled}
                            className="px-3 py-1 bg-secondary-container text-on-secondary-container font-bold rounded flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-on-surface truncate">
                              {project.name}
                            </span>
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/50">
                                ACTIVE
                              </span>
                            )}
                            {project.is_archived && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-950/60 text-amber-300 border border-amber-500/40">
                                ARCHIVED
                              </span>
                            )}
                          </div>
                          {project.description && (
                            <p className="text-[11px] font-sans text-on-surface-variant truncate">
                              {project.description}
                            </p>
                          )}
                          <div className="text-[10px] text-on-surface-variant/80">
                            Updated: {new Date(project.updated_at).toLocaleString()}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => void handleSwitch(project.id)}
                              disabled={disabled}
                              className="px-2.5 py-1.5 bg-secondary-container text-on-secondary-container font-bold rounded hover:brightness-110 cursor-pointer disabled:opacity-50"
                            >
                              Open
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(project.id);
                              setEditName(project.name);
                              setEditDesc(project.description || '');
                              setConfirmDeleteId(null);
                            }}
                            disabled={disabled}
                            title="Rename / Edit Project"
                            className="p-1.5 bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-white rounded border border-outline-variant/30 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleArchive(project)}
                            disabled={disabled}
                            title={project.is_archived ? 'Restore Project' : 'Archive Project'}
                            className="p-1.5 bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-amber-300 rounded border border-outline-variant/30 cursor-pointer"
                          >
                            {project.is_archived ? (
                              <ArchiveRestore className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {isDeleting ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(project.id)}
                                disabled={disabled}
                                className="px-2 py-1 bg-error-container text-on-error-container font-bold rounded cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 bg-surface-container-highest text-on-surface rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(project.id)}
                              disabled={disabled}
                              title="Delete Project"
                              className="p-1.5 bg-surface-container-high hover:bg-error-container/70 text-error rounded border border-outline-variant/30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
