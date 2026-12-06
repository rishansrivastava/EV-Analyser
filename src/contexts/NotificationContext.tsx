import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PENDING_LOGIN_NOTIFICATION_KEY, useAuth } from './AuthContext';
import {
  clearAllNotifications,
  computeUnreadCount,
  createNotification,
  CreateNotificationInput,
  deleteNotification,
  fetchNotifications,
  isMissingNotificationsTableError,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  subscribeToNotifications,
} from '../services/notificationService';
import type { NotificationRow } from '../types/database';

export interface NotifyOptions extends CreateNotificationInput {
  dedupeKey?: string;
  cooldownMs?: number;
}

interface NotificationContextValue {
  notifications: NotificationRow[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  tableMissing: boolean;
  refreshNotifications: () => Promise<void>;
  notify: (options: NotifyOptions) => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  removeNotification: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

const MAX_DISPLAYED_NOTIFICATIONS = 50;
const DEFAULT_DEDUPE_COOLDOWN_MS = 5000;

function upsertSortedNotification(
  list: NotificationRow[],
  incoming: NotificationRow,
): NotificationRow[] {
  const withoutExisting = list.filter((item) => item.id !== incoming.id);
  const next = [incoming, ...withoutExisting];
  next.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return next.slice(0, MAX_DISPLAYED_NOTIFICATIONS);
}

function consumePendingLoginMethod(): string | null {
  try {
    const method = sessionStorage.getItem(PENDING_LOGIN_NOTIFICATION_KEY);
    if (method) {
      sessionStorage.removeItem(PENDING_LOGIN_NOTIFICATION_KEY);
      return method;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function getFriendlyErrorMessage(err: unknown, fallback: string): string {
  if (isMissingNotificationsTableError(err)) {
    return 'Notifications table is not initialized yet. Run migration 002_notifications.sql in Supabase.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, session, isConfigured } = useAuth();
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState<boolean>(false);

  const recentDedupeRef = useRef<Map<string, number>>(new Map());
  const tableMissingRef = useRef<boolean>(false);
  const activeUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    tableMissingRef.current = tableMissing;
  }, [tableMissing]);

  useEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
  }, [user?.id]);

  const refreshNotifications = useCallback(async () => {
    if (!isConfigured || !user || !session) {
      setNotifications([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const rows = await fetchNotifications(40);
      if (activeUserIdRef.current !== user.id) return;
      setNotifications(rows);
      setTableMissing(false);
    } catch (err) {
      if (activeUserIdRef.current !== user.id) return;
      const missing = isMissingNotificationsTableError(err);
      setTableMissing(missing);
      setError(getFriendlyErrorMessage(err, 'Unable to load notifications.'));
    } finally {
      if (activeUserIdRef.current === user.id) {
        setLoading(false);
      }
    }
  }, [isConfigured, session, user]);

  const notify = useCallback(
    async (options: NotifyOptions) => {
      if (!isConfigured || !user || !session || tableMissingRef.current) {
        return;
      }

      if (options.dedupeKey) {
        const now = Date.now();
        const cooldown = options.cooldownMs ?? DEFAULT_DEDUPE_COOLDOWN_MS;
        const lastAt = recentDedupeRef.current.get(options.dedupeKey);
        if (lastAt !== undefined && now - lastAt < cooldown) {
          return;
        }
        recentDedupeRef.current.set(options.dedupeKey, now);
      }

      try {
        const created = await createNotification({
          title: options.title,
          message: options.message,
          type: options.type,
          category: options.category,
          link: options.link,
        });
        if (activeUserIdRef.current === user.id) {
          setNotifications((prev) => upsertSortedNotification(prev, created));
          setTableMissing(false);
          setError(null);
        }
      } catch (err) {
        // Notification failures must never disrupt primary engineering workflows.
        if (isMissingNotificationsTableError(err)) {
          setTableMissing(true);
          setError(getFriendlyErrorMessage(err, 'Notifications table missing.'));
        }
      }
    },
    [isConfigured, session, user],
  );

  // Fetch initial notifications, record interactive sign-in once, and maintain Realtime channel
  useEffect(() => {
    if (!isConfigured || !user || !session) {
      setNotifications([]);
      setLoading(false);
      setError(null);
      setTableMissing(false);
      recentDedupeRef.current.clear();
      return;
    }

    let cancelled = false;

    const initialize = async () => {
      setLoading(true);
      setError(null);

      try {
        const rows = await fetchNotifications(40);
        if (cancelled) return;
        setNotifications(rows);
        setTableMissing(false);

        const loginMethod = consumePendingLoginMethod();
        if (loginMethod) {
          const emailLabel = user.email ? ` as ${user.email}` : '';
          await notify({
            title: 'Signed In',
            message: `Authenticated via ${loginMethod}${emailLabel}.`,
            type: 'info',
            category: 'security',
            link: 'dashboard',
            dedupeKey: `signin:${user.id}:${loginMethod}`,
            cooldownMs: 15000,
          });
        }
      } catch (err) {
        if (cancelled) return;
        consumePendingLoginMethod();
        const missing = isMissingNotificationsTableError(err);
        setTableMissing(missing);
        setError(getFriendlyErrorMessage(err, 'Unable to load notifications.'));
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void initialize();

    const unsubscribe = subscribeToNotifications(user.id, {
      onInsert: (row) => {
        setNotifications((prev) => upsertSortedNotification(prev, row));
      },
      onUpdate: (row) => {
        setNotifications((prev) =>
          prev.map((item) => (item.id === row.id ? row : item)),
        );
      },
      onDelete: (deletedId) => {
        setNotifications((prev) => prev.filter((item) => item.id !== deletedId));
      },
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isConfigured, notify, session, user]);

  const markAsRead = useCallback(
    async (id: string) => {
      const target = notifications.find((item) => item.id === id);
      if (!target || target.is_read) return;

      const snapshot = notifications;
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, is_read: true } : item)),
      );
      setError(null);

      try {
        await markNotificationAsRead(id);
      } catch (err) {
        setNotifications(snapshot);
        setError(getFriendlyErrorMessage(err, 'Failed to mark notification as read.'));
      }
    },
    [notifications],
  );

  const markAllAsRead = useCallback(async () => {
    if (computeUnreadCount(notifications) === 0) return;

    const snapshot = notifications;
    setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
    setError(null);

    try {
      await markAllNotificationsAsRead();
    } catch (err) {
      setNotifications(snapshot);
      setError(getFriendlyErrorMessage(err, 'Failed to mark all notifications as read.'));
    }
  }, [notifications]);

  const removeNotification = useCallback(
    async (id: string) => {
      const snapshot = notifications;
      setNotifications((prev) => prev.filter((item) => item.id !== id));
      setError(null);

      try {
        await deleteNotification(id);
      } catch (err) {
        setNotifications(snapshot);
        setError(getFriendlyErrorMessage(err, 'Failed to delete notification.'));
      }
    },
    [notifications],
  );

  const clearAll = useCallback(async () => {
    if (notifications.length === 0) return;

    const snapshot = notifications;
    setNotifications([]);
    setError(null);

    try {
      await clearAllNotifications();
    } catch (err) {
      setNotifications(snapshot);
      setError(getFriendlyErrorMessage(err, 'Failed to clear notifications.'));
    }
  }, [notifications]);

  const unreadCount = useMemo(() => computeUnreadCount(notifications), [notifications]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      loading,
      error,
      tableMissing,
      refreshNotifications,
      notify,
      markAsRead,
      markAllAsRead,
      removeNotification,
      clearAll,
    }),
    [
      clearAll,
      error,
      loading,
      markAllAsRead,
      markAsRead,
      notifications,
      notify,
      refreshNotifications,
      removeNotification,
      tableMissing,
      unreadCount,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
