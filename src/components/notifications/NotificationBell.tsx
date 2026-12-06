import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  FileText,
  FolderKanban,
  Info,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ViewTab } from '../layout/Sidebar';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  formatNotificationTime,
  normalizeNotificationLink,
} from '../../services/notificationService';
import type {
  NotificationCategory,
  NotificationRow,
  NotificationType,
} from '../../types/database';

interface NotificationBellProps {
  onNavigate?: (view: ViewTab) => void;
}

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  project: 'Project',
  simulation: 'Simulation',
  report: 'Report',
  security: 'Security',
  system: 'System',
};

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'project':
      return FolderKanban;
    case 'simulation':
      return Activity;
    case 'report':
      return FileText;
    case 'security':
      return ShieldCheck;
    case 'system':
    default:
      return Server;
  }
}

function getTypeAccentClasses(type: NotificationType): {
  iconBg: string;
  iconColor: string;
} {
  switch (type) {
    case 'success':
      return {
        iconBg: 'bg-emerald-950/60 border-emerald-500/40',
        iconColor: 'text-emerald-400',
      };
    case 'warning':
      return {
        iconBg: 'bg-amber-950/60 border-amber-500/40',
        iconColor: 'text-amber-300',
      };
    case 'error':
      return {
        iconBg: 'bg-error-container/50 border-error/40',
        iconColor: 'text-error',
      };
    case 'info':
    default:
      return {
        iconBg: 'bg-surface-container-high border-secondary/30',
        iconColor: 'text-secondary-fixed',
      };
  }
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ onNavigate }) => {
  const {
    notifications,
    unreadCount,
    loading,
    error,
    tableMissing,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    removeNotification,
    clearAll,
  } = useNotifications();

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    setIsOpen((prev) => !prev);
  };

  const handleItemClick = (item: NotificationRow) => {
    if (!item.is_read) {
      void markAsRead(item.id);
    }
    const targetView = normalizeNotificationLink(item.link);
    if (targetView && onNavigate) {
      onNavigate(targetView);
    }
    setIsOpen(false);
  };

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        aria-expanded={isOpen}
        aria-haspopup="true"
        title={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        className={`relative p-1.5 rounded-lg transition-colors cursor-pointer ${
          isOpen
            ? 'bg-surface-container-high text-on-surface'
            : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
        }`}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-bold leading-none flex items-center justify-center shadow-sm"
          >
            {badgeLabel}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className="fixed inset-x-3 top-16 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-96 z-50 bg-surface-container-low border border-outline-variant/30 rounded-xl shadow-2xl overflow-hidden"
        >
          {/* Dropdown Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-surface-container border-b border-outline-variant/20">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-secondary-container text-secondary-fixed">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void refreshNotifications()}
                disabled={loading}
                title="Refresh notifications"
                className="p-1 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer disabled:opacity-40"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                />
              </button>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllAsRead()}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-secondary-fixed hover:bg-surface-container-high transition-colors cursor-pointer"
                  title="Mark all notifications as read"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all read</span>
                </button>
              )}

              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearAll()}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-on-surface-variant hover:text-error hover:bg-error-container/40 transition-colors cursor-pointer"
                  title="Clear all notifications"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear all</span>
                </button>
              )}
            </div>
          </div>

          {/* Error / Migration Banner */}
          {error && (
            <div className="px-4 py-2.5 bg-amber-950/40 border-b border-amber-500/30 flex items-start gap-2 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="leading-snug">{error}</p>
                {!tableMissing && (
                  <button
                    type="button"
                    onClick={() => void refreshNotifications()}
                    className="mt-1 text-[11px] font-semibold text-amber-300 underline hover:text-amber-100 cursor-pointer"
                  >
                    Try again
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Notification List / Loading / Empty State */}
          <div className="max-h-[24rem] overflow-y-auto divide-y divide-outline-variant/15">
            {loading && notifications.length === 0 ? (
              <div className="py-10 px-4 flex flex-col items-center justify-center gap-2 text-on-surface-variant text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-secondary-fixed" />
                <span>Loading notifications...</span>
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 px-6 flex flex-col items-center justify-center text-center gap-2">
                <div className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant">
                  <Info className="w-4 h-4" />
                </div>
                <p className="text-xs font-medium text-on-surface">
                  No notifications yet
                </p>
                <p className="text-[11px] text-on-surface-variant max-w-[240px]">
                  Project saves, simulation snapshots, equilibrium alerts, and report exports appear here.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const CategoryIcon = getCategoryIcon(item.category);
                const accent = getTypeAccentClasses(item.type);
                const targetView = normalizeNotificationLink(item.link);
                const isClickable = Boolean(targetView && onNavigate) || !item.is_read;

                return (
                  <div
                    key={item.id}
                    className={`group flex items-start gap-3 px-4 py-3 transition-colors ${
                      item.is_read
                        ? 'bg-transparent opacity-75 hover:opacity-100 hover:bg-surface-container/40'
                        : 'bg-surface-container/75 hover:bg-surface-container'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${accent.iconBg}`}
                    >
                      <CategoryIcon className={`w-4 h-4 ${accent.iconColor}`} />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleItemClick(item)}
                      disabled={!isClickable}
                      className="flex-1 min-w-0 text-left cursor-pointer disabled:cursor-default"
                    >
                      <div className="flex items-center gap-1.5">
                        {!item.is_read && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0"
                            aria-label="Unread"
                          />
                        )}
                        <span
                          className={`text-xs truncate ${
                            item.is_read
                              ? 'font-medium text-on-surface-variant'
                              : 'font-semibold text-on-surface'
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>

                      <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant line-clamp-2">
                        {item.message}
                      </p>

                      <div className="mt-1.5 flex items-center gap-2 text-[10px] text-on-surface-variant/80">
                        <span className="uppercase tracking-wider font-medium text-secondary-fixed/80">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <span>•</span>
                        <span>{formatNotificationTime(item.created_at)}</span>
                        {targetView && (
                          <>
                            <span>•</span>
                            <span className="text-secondary-fixed capitalize">
                              Open {targetView}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-col items-center gap-1 shrink-0">
                      {!item.is_read && (
                        <button
                          type="button"
                          onClick={() => void markAsRead(item.id)}
                          title="Mark as read"
                          aria-label={`Mark "${item.title}" as read`}
                          className="p-1 rounded text-on-surface-variant hover:text-secondary-fixed hover:bg-surface-container-high transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void removeNotification(item.id)}
                        title="Dismiss notification"
                        aria-label={`Delete "${item.title}"`}
                        className="p-1 rounded text-on-surface-variant hover:text-error hover:bg-error-container/40 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
