import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { ViewTab } from '../components/layout/Sidebar';
import type {
  Database,
  NotificationCategory,
  NotificationRow,
  NotificationType,
} from '../types/database';

export type NotificationClient = SupabaseClient<Database>;

export interface CreateNotificationInput {
  title: string;
  message: string;
  type: NotificationType;
  category: NotificationCategory;
  link?: ViewTab | string | null;
}

export interface NotificationRealtimeHandlers {
  onInsert?: (row: NotificationRow) => void;
  onUpdate?: (row: NotificationRow) => void;
  onDelete?: (deletedId: string) => void;
}

const VALID_VIEW_TABS: readonly ViewTab[] = [
  'dashboard',
  'inputs',
  'simulation',
  'analysis',
  'reports',
];

const MAX_TITLE_LENGTH = 140;
const MAX_MESSAGE_LENGTH = 500;

export function computeUnreadCount(notifications: readonly NotificationRow[]): number {
  let count = 0;
  for (const item of notifications) {
    if (!item.is_read) {
      count += 1;
    }
  }
  return count;
}

export function normalizeNotificationLink(link: string | null | undefined): ViewTab | null {
  if (!link) return null;
  const cleaned = link.trim().replace(/^#?\/+/, '').toLowerCase();
  if ((VALID_VIEW_TABS as readonly string[]).includes(cleaned)) {
    return cleaned as ViewTab;
  }
  return null;
}

export function formatNotificationTime(isoTimestamp: string, nowMs: number = Date.now()): string {
  const parsedMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsedMs)) {
    return 'Recently';
  }
  const diffSeconds = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  if (diffSeconds < 45) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  const diffDays = Math.floor(diffSeconds / 86400);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(parsedMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function isMissingNotificationsTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code : '';
  const message = typeof record.message === 'string' ? record.message : '';
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /notifications.*does not exist/i.test(message) ||
    /could not find the table.*notifications/i.test(message)
  );
}

function getClientOrThrow(client?: NotificationClient | null): NotificationClient {
  const resolved = client === undefined ? supabase : client;
  if (!resolved) {
    throw new Error('Supabase client is not configured.');
  }
  return resolved;
}

/**
 * Resolves the authenticated user's ID strictly from the Supabase Auth session.
 * Never accepts or trusts a caller-supplied user_id.
 */
async function requireAuthenticatedUserId(client: NotificationClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  return data.user.id;
}

export async function fetchNotifications(
  limit = 40,
  client?: NotificationClient | null,
): Promise<NotificationRow[]> {
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);

  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const { data, error } = await resolved
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function createNotification(
  input: CreateNotificationInput,
  client?: NotificationClient | null,
): Promise<NotificationRow> {
  const title = input.title.trim().slice(0, MAX_TITLE_LENGTH);
  const message = input.message.trim().slice(0, MAX_MESSAGE_LENGTH);

  if (!title) {
    throw new Error('Notification title is required.');
  }
  if (!message) {
    throw new Error('Notification message is required.');
  }

  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);

  const { data, error } = await resolved
    .from('notifications')
    .insert({
      user_id: userId,
      title,
      message,
      type: input.type,
      category: input.category,
      link: normalizeNotificationLink(input.link),
      is_read: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw error ?? new Error('Failed to create notification.');
  }

  return data;
}

export async function markNotificationAsRead(
  notificationId: string,
  client?: NotificationClient | null,
): Promise<void> {
  if (!notificationId) return;
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);

  const { error } = await resolved
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId)
    .eq('user_id', userId);

  if (error) {
    throw error;
  }
}

export async function markAllNotificationsAsRead(
  client?: NotificationClient | null,
): Promise<void> {
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);

  const { error } = await resolved
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) {
    throw error;
  }
}

export async function deleteNotification(
  notificationId: string,
  client?: NotificationClient | null,
): Promise<void> {
  if (!notificationId) return;
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);

  const { error } = await resolved
    .from('notifications')
    .delete()
    .eq('id', notificationId)
    .eq('user_id', userId);

  if (error) {
    throw error;
  }
}

export async function clearAllNotifications(
  client?: NotificationClient | null,
): Promise<void> {
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);

  const { error } = await resolved
    .from('notifications')
    .delete()
    .eq('user_id', userId);

  if (error) {
    throw error;
  }
}

/**
 * Subscribes to Realtime row changes on `public.notifications` filtered to the
 * authenticated user's `user_id`. Always returns an idempotent unsubscribe callback.
 */
export function subscribeToNotifications(
  userId: string,
  handlers: NotificationRealtimeHandlers,
  client?: NotificationClient | null,
): () => void {
  const resolved = client === undefined ? supabase : client;
  if (!resolved || !userId) {
    return () => {};
  }

  const channelName = `notifications:${userId}:${Date.now()}`;
  const channel: RealtimeChannel = resolved
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const row = payload.new as NotificationRow | undefined;
        if (row && row.user_id === userId) {
          handlers.onInsert?.(row);
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const row = payload.new as NotificationRow | undefined;
        if (row && row.user_id === userId) {
          handlers.onUpdate?.(row);
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const oldRow = payload.old as { id?: string } | undefined;
        if (oldRow?.id) {
          handlers.onDelete?.(oldRow.id);
        }
      },
    )
    .subscribe();

  return () => {
    void resolved.removeChannel(channel);
  };
}
