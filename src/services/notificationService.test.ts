import { describe, expect, it, vi } from 'vitest';
import {
  clearAllNotifications,
  computeUnreadCount,
  createNotification,
  deleteNotification,
  fetchNotifications,
  formatNotificationTime,
  isMissingNotificationsTableError,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  normalizeNotificationLink,
  NotificationClient,
  subscribeToNotifications,
} from './notificationService';
import type { NotificationRow } from '../types/database';

function makeNotification(overrides: Partial<NotificationRow> = {}): NotificationRow {
  return {
    id: 'notif-1',
    user_id: 'user-123',
    title: 'Project Saved',
    message: 'Saved chassis geometry.',
    type: 'success',
    category: 'project',
    is_read: false,
    link: 'inputs',
    created_at: '2026-12-07T01:00:00.000Z',
    ...overrides,
  };
}

describe('notificationService pure helpers', () => {
  it('computes unread notification count accurately', () => {
    const items: NotificationRow[] = [
      makeNotification({ id: '1', is_read: false }),
      makeNotification({ id: '2', is_read: true }),
      makeNotification({ id: '3', is_read: false }),
    ];
    expect(computeUnreadCount(items)).toBe(2);
    expect(computeUnreadCount([])).toBe(0);
  });

  it('normalizes valid ViewTab links and rejects invalid destinations', () => {
    expect(normalizeNotificationLink('inputs')).toBe('inputs');
    expect(normalizeNotificationLink('#/simulation')).toBe('simulation');
    expect(normalizeNotificationLink('/Reports')).toBe('reports');
    expect(normalizeNotificationLink('https://evil.example.com')).toBeNull();
    expect(normalizeNotificationLink(null)).toBeNull();
  });

  it('formats notification timestamps into concise relative labels', () => {
    const now = Date.parse('2026-12-07T02:00:00.000Z');
    expect(formatNotificationTime('2026-12-07T01:59:45.000Z', now)).toBe('Just now');
    expect(formatNotificationTime('2026-12-07T01:45:00.000Z', now)).toBe('15m ago');
    expect(formatNotificationTime('2026-12-06T23:00:00.000Z', now)).toBe('3h ago');
    expect(formatNotificationTime('2026-12-04T02:00:00.000Z', now)).toBe('3d ago');
    expect(formatNotificationTime('invalid-date', now)).toBe('Recently');
  });

  it('detects missing notifications table PostgREST and Postgres errors', () => {
    expect(isMissingNotificationsTableError({ code: 'PGRST205' })).toBe(true);
    expect(isMissingNotificationsTableError({ code: '42P01' })).toBe(true);
    expect(
      isMissingNotificationsTableError({
        message: 'Could not find the table public.notifications in the schema cache',
      }),
    ).toBe(true);
    expect(isMissingNotificationsTableError(new Error('Network timeout'))).toBe(false);
  });
});

describe('notificationService CRUD and Realtime ownership enforcement', () => {
  it('fetches notifications scoped to authenticated session user_id', async () => {
    const expectedRows = [makeNotification()];
    const limitMock = vi.fn().mockResolvedValue({ data: expectedRows, error: null });
    const orderMock = vi.fn().mockReturnValue({ limit: limitMock });
    const eqMock = vi.fn().mockReturnValue({ order: orderMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
    const fromMock = vi.fn().mockReturnValue({ select: selectMock });

    const mockClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }),
      },
      from: fromMock,
    } as unknown as NotificationClient;

    const rows = await fetchNotifications(25, mockClient);

    expect(fromMock).toHaveBeenCalledWith('notifications');
    expect(eqMock).toHaveBeenCalledWith('user_id', 'user-123');
    expect(orderMock).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(limitMock).toHaveBeenCalledWith(25);
    expect(rows).toEqual(expectedRows);
  });

  it('creates notifications deriving user_id strictly from auth session and normalizing link', async () => {
    const createdRow = makeNotification({ id: 'created-1', link: 'reports' });
    const singleMock = vi.fn().mockResolvedValue({ data: createdRow, error: null });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    const fromMock = vi.fn().mockReturnValue({ insert: insertMock });

    const mockClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-abc' } }, error: null }),
      },
      from: fromMock,
    } as unknown as NotificationClient;

    const result = await createNotification(
      {
        title: '  Report Generated  ',
        message: '  CAE snapshot saved.  ',
        type: 'success',
        category: 'report',
        link: '#/reports',
      },
      mockClient,
    );

    expect(insertMock).toHaveBeenCalledWith({
      user_id: 'user-abc',
      title: 'Report Generated',
      message: 'CAE snapshot saved.',
      type: 'success',
      category: 'report',
      link: 'reports',
      is_read: false,
    });
    expect(result).toEqual(createdRow);
  });

  it('rejects expired or unauthenticated sessions cleanly', async () => {
    const mockClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: new Error('JWT expired') }),
      },
    } as unknown as NotificationClient;

    await expect(fetchNotifications(20, mockClient)).rejects.toThrow(
      'Authentication session expired',
    );
  });

  it('marks one and all notifications as read with user_id filter', async () => {
    const eqSecond = vi.fn().mockResolvedValue({ error: null });
    const eqFirst = vi.fn().mockReturnValue({ eq: eqSecond });
    const updateMock = vi.fn().mockReturnValue({ eq: eqFirst });
    const fromMock = vi.fn().mockReturnValue({ update: updateMock });

    const mockClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }),
      },
      from: fromMock,
    } as unknown as NotificationClient;

    await markNotificationAsRead('notif-1', mockClient);
    expect(updateMock).toHaveBeenCalledWith({ is_read: true });
    expect(eqFirst).toHaveBeenCalledWith('id', 'notif-1');
    expect(eqSecond).toHaveBeenCalledWith('user_id', 'user-123');

    eqFirst.mockClear();
    eqSecond.mockClear();
    await markAllNotificationsAsRead(mockClient);
    expect(eqFirst).toHaveBeenCalledWith('user_id', 'user-123');
    expect(eqSecond).toHaveBeenCalledWith('is_read', false);
  });

  it('deletes one and clears all notifications scoped to user_id', async () => {
    const eqFinal = vi.fn().mockResolvedValue({ error: null });
    const eqDeleteOne = vi.fn().mockReturnValue({ eq: eqFinal });
    const deleteMock = vi.fn().mockImplementation(() => ({
      eq: (col: string, val: string) => {
        if (col === 'user_id') {
          return Promise.resolve({ error: null });
        }
        return eqDeleteOne(col, val);
      },
    }));
    const fromMock = vi.fn().mockReturnValue({ delete: deleteMock });

    const mockClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }),
      },
      from: fromMock,
    } as unknown as NotificationClient;

    await deleteNotification('notif-9', mockClient);
    expect(eqDeleteOne).toHaveBeenCalledWith('id', 'notif-9');
    expect(eqFinal).toHaveBeenCalledWith('user_id', 'user-123');

    await clearAllNotifications(mockClient);
    expect(deleteMock).toHaveBeenCalledTimes(2);
  });

  it('subscribes to user-filtered Realtime events and unsubscribes cleanly', () => {
    interface MockRealtimeChannel {
      on: (
        type: string,
        filter: { event: string },
        cb: (payload: unknown) => void,
      ) => MockRealtimeChannel;
      subscribe: () => MockRealtimeChannel;
    }

    const callbacks: Array<{ event: string; cb: (payload: unknown) => void }> = [];
    const subscribeMock = vi.fn((): MockRealtimeChannel => channelObj);
    const channelObj: MockRealtimeChannel = {
      on: vi.fn((_type: string, filter: { event: string }, cb: (payload: unknown) => void): MockRealtimeChannel => {
        callbacks.push({ event: filter.event, cb });
        return channelObj;
      }),
      subscribe: subscribeMock,
    };
    const removeChannelMock = vi.fn().mockResolvedValue('ok');

    const mockClient = {
      channel: vi.fn().mockReturnValue(channelObj),
      removeChannel: removeChannelMock,
    } as unknown as NotificationClient;

    const onInsert = vi.fn();
    const onUpdate = vi.fn();
    const onDelete = vi.fn();

    const unsubscribe = subscribeToNotifications(
      'user-123',
      { onInsert, onUpdate, onDelete },
      mockClient,
    );

    expect(subscribeMock).toHaveBeenCalledTimes(1);
    expect(channelObj.on).toHaveBeenCalledTimes(3);

    const ownRow = makeNotification({ id: 'n-live', user_id: 'user-123' });
    const otherUserRow = makeNotification({ id: 'n-other', user_id: 'other-user' });

    callbacks.find((c) => c.event === 'INSERT')?.cb({ new: ownRow });
    callbacks.find((c) => c.event === 'INSERT')?.cb({ new: otherUserRow });
    expect(onInsert).toHaveBeenCalledTimes(1);
    expect(onInsert).toHaveBeenCalledWith(ownRow);

    callbacks.find((c) => c.event === 'UPDATE')?.cb({ new: { ...ownRow, is_read: true } });
    expect(onUpdate).toHaveBeenCalledTimes(1);

    callbacks.find((c) => c.event === 'DELETE')?.cb({ old: { id: 'n-live' } });
    expect(onDelete).toHaveBeenCalledWith('n-live');

    unsubscribe();
    expect(removeChannelMock).toHaveBeenCalledWith(channelObj);
  });
});
