import React from 'react';
import {
  LayoutDashboard,
  Sliders,
  Play,
  LineChart,
  FileText,
  RotateCcw,
  FolderOpen,
  Save,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type { ProjectRow } from '../../types/database';

export type ViewTab = 'dashboard' | 'inputs' | 'simulation' | 'analysis' | 'reports';
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

interface SidebarProps {
  activeView: ViewTab;
  onSelectView: (view: ViewTab) => void;
  onOpenResetModal: () => void;
  projects: ProjectRow[];
  activeProject: ProjectRow | null;
  saveStatus: SaveStatus;
  onSelectProject: (projectId: string) => void;
  onOpenProjectManager: () => void;
  onSaveProject: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  onOpenResetModal,
  projects,
  activeProject,
  saveStatus,
  onSelectProject,
  onOpenProjectManager,
  onSaveProject,
}) => {
  const navItems: { id: ViewTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-5 h-5 mr-3" /> },
    { id: 'inputs', label: 'Project Inputs', icon: <Sliders className="w-5 h-5 mr-3" /> },
    { id: 'simulation', label: 'Simulation', icon: <Play className="w-5 h-5 mr-3" /> },
    { id: 'analysis', label: 'Analysis', icon: <LineChart className="w-5 h-5 mr-3" /> },
    { id: 'reports', label: 'Reports', icon: <FileText className="w-5 h-5 mr-3" /> },
  ];

  const activeProjects = projects.filter((p) => !p.is_archived || p.id === activeProject?.id);

  return (
    <aside className="fixed left-0 top-0 h-full w-72 bg-surface-container-low z-50 flex flex-col pt-6 pb-8 border-r border-outline-variant/20 font-mono">
      <div className="px-6 mb-5 space-y-3">
        <div>
          <div className="text-sm font-bold text-primary uppercase tracking-wider">EV Chassis Analyzer</div>
          <div className="text-[11px] text-on-surface-variant mt-1 truncate">
            Project: <span className="text-secondary-fixed font-semibold">{activeProject ? activeProject.name : 'None Selected'}</span>
          </div>
        </div>

        {/* Project Switcher & Cloud Controls */}
        <div className="bg-surface-container p-2.5 rounded-lg border border-outline-variant/30 space-y-2 text-[11px]">
          <select
            aria-label="Active EV Chassis Project"
            value={activeProject?.id || ''}
            onChange={(e) => {
              if (e.target.value) onSelectProject(e.target.value);
            }}
            disabled={activeProjects.length === 0}
            className="w-full bg-surface-container-highest text-on-surface px-2 py-1.5 rounded border border-outline-variant/40 focus:border-secondary-fixed outline-none text-[11px] cursor-pointer disabled:opacity-50"
          >
            {activeProjects.length === 0 ? (
              <option value="">No projects</option>
            ) : (
              activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.is_archived ? ' (Archived)' : ''}
                </option>
              ))
            )}
          </select>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenProjectManager}
              className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded bg-surface-container-high hover:bg-surface-bright text-secondary-fixed border border-outline-variant/40 transition-colors cursor-pointer"
              title="Create, switch, rename, archive, or delete projects"
            >
              <FolderOpen className="w-3.5 h-3.5" /> Projects
            </button>

            <button
              type="button"
              onClick={onSaveProject}
              disabled={!activeProject || saveStatus === 'saving'}
              className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded bg-secondary-container text-on-secondary-container font-bold hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
              title="Save chassis parameters and components"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saveStatus === 'saving' ? 'Saving' : 'Save'}</span>
            </button>
          </div>

          {activeProject && (
            <div className="flex items-center justify-between text-[10px] pt-0.5 text-on-surface-variant">
              <span>Sync:</span>
              {saveStatus === 'saved' ? (
                <span className="text-emerald-400 flex items-center gap-1 font-semibold">
                  <CheckCircle2 className="w-3 h-3" /> Saved
                </span>
              ) : saveStatus === 'saving' ? (
                <span className="text-cyan-300 font-semibold">Saving...</span>
              ) : saveStatus === 'error' ? (
                <span className="text-error flex items-center gap-1 font-semibold">
                  <AlertTriangle className="w-3 h-3" /> Save Error
                </span>
              ) : (
                <span className="text-amber-300 font-semibold">Unsaved</span>
              )}
            </div>
          )}
        </div>
      </div>

      <nav className="flex-1 px-4 space-y-1">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectView(item.id)}
              className={`w-full flex items-center px-4 py-3 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                isActive
                  ? 'bg-primary-container text-on-primary-container font-semibold'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="px-6 pt-4 border-t border-outline-variant/30 flex justify-between items-center text-xs text-on-surface-variant">
        <span>All rights reserved by Rishan</span>
        <button
          onClick={onOpenResetModal}
          disabled={!activeProject}
          className="text-secondary-fixed hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset Project
        </button>
      </div>
    </aside>
  );
};
