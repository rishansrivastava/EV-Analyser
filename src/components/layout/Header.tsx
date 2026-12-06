import React, { useState } from 'react';
import { ViewTab, SaveStatus } from './Sidebar';
import { User, LogOut, Save } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ProfileModal } from '../auth/ProfileModal';
import { NotificationBell } from '../notifications/NotificationBell';

interface HeaderProps {
  activeView: ViewTab;
  projectName?: string | null;
  saveStatus?: SaveStatus;
  onSaveProject?: () => void;
  onNavigate?: (view: ViewTab) => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  projectName,
  saveStatus = 'saved',
  onSaveProject,
  onNavigate,
}) => {
  const { user, profile, signOut } = useAuth();
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const titles: Record<ViewTab, { title: string; badge: string }> = {
    dashboard: { title: 'Load Distribution Analyzer', badge: 'STATIC ANALYSIS' },
    inputs: { title: 'Project Inputs & Configuration', badge: 'SETUP MODE' },
    simulation: { title: 'Load Distribution Analyzer', badge: 'STATIC ANALYSIS' },
    analysis: { title: 'Detailed Engineering Analysis', badge: 'TELEMETRY' },
    reports: { title: 'EV Chassis Report', badge: 'CAE EXPORT' },
  };

  const current = titles[activeView] || titles.dashboard;
  const displayName = profile?.full_name || user?.email || 'Engineer';

  return (
    <>
      <header className="fixed top-0 left-72 right-0 h-16 bg-surface/90 backdrop-blur-md z-40 flex items-center justify-between px-8 border-b border-outline-variant/20 font-mono">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-lg font-bold text-on-surface truncate">{current.title}</span>
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-0.5 bg-surface-container-high rounded-full border border-outline-variant/30 shrink-0">
            <span className="w-2 h-2 rounded-full bg-secondary-fixed-dim"></span>
            <span className="text-xs text-secondary-fixed uppercase tracking-wider font-semibold">
              {current.badge}
            </span>
          </div>
          {projectName && (
            <span className="hidden xl:inline-block text-xs text-on-surface-variant bg-surface-container px-2.5 py-0.5 rounded border border-outline-variant/30 max-w-[200px] truncate">
              {projectName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {projectName && onSaveProject && (
            <button
              type="button"
              onClick={onSaveProject}
              disabled={saveStatus === 'saving'}
              title="Save active project to Supabase"
              className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                saveStatus === 'unsaved'
                  ? 'bg-amber-950/50 border-amber-500/60 text-amber-300 hover:bg-amber-950/80'
                  : saveStatus === 'error'
                  ? 'bg-error-container/50 border-error/60 text-error'
                  : 'bg-surface-container border-outline-variant/30 text-secondary-fixed hover:bg-surface-container-high'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {saveStatus === 'saving'
                  ? 'Saving...'
                  : saveStatus === 'unsaved'
                  ? 'Save Changes'
                  : saveStatus === 'error'
                  ? 'Retry Save'
                  : 'Saved'}
              </span>
            </button>
          )}

          <NotificationBell onNavigate={onNavigate} />

          <button
            type="button"
            onClick={() => setIsProfileOpen(true)}
            title="Open Engineer Profile"
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 transition-colors cursor-pointer"
          >
            <span className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-on-primary font-bold shrink-0">
              <User className="w-4 h-4" />
            </span>
            <span className="hidden md:block text-xs text-on-surface max-w-[160px] truncate">
              {displayName}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void signOut()}
            title="Sign Out"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-error-container/60 text-on-surface-variant hover:text-on-error-container border border-outline-variant/30 transition-colors text-xs cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </>
  );
};
