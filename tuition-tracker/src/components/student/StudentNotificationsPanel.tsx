'use client';

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { markStudentNotifsRead } from '@/lib/studentNotificationsApi';
import { studentDb } from '@/lib/firebaseStudent';
import { useToast } from '@/context/ToastContext';
import type { StudentNotification } from '@/types';

const ICONS: Record<string, string> = {
  attendance: '✅',
  fee: '💳',
  class: '📅',
  general: 'ti ti-bell',
};

const COLORS: Record<string, string> = {
  attendance: 'text-accent2 bg-accent/10',
  fee: 'text-green bg-green/10',
  class: 'text-amber bg-amber/10',
  general: 'text-accent2 bg-accent/10',
};

interface StudentNotificationsPanelProps {
  open: boolean;
  onClose: () => void;
  notifications: StudentNotification[];
}

export default function StudentNotificationsPanel({
  open,
  onClose,
  notifications,
}: StudentNotificationsPanelProps) {
  const { toast } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  // Newest first, maximum 20 notifications.
  const latestNotifications = useMemo(
    () =>
      [...notifications]
        .sort((a, b) => {
          const timeA = a.time ? new Date(a.time).getTime() : 0;
          const timeB = b.time ? new Date(b.time).getTime() : 0;
          return timeB - timeA;
        })
        .slice(0, 20),
    [notifications]
  );

  const list = useMemo(
    () =>
      filter === 'unread'
        ? latestNotifications.filter((n) => !n.read)
        : latestNotifications,
    [latestNotifications, filter]
  );

  const unread = notifications.filter((n) => !n.read).length;

  async function markAsRead(id: string) {
    try {
      await markStudentNotifsRead([id], true, studentDb);
    } catch {
      toast('Could not update notification', 'red');
    }
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 z-[350] transition-opacity ${
          open
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />

      {/* Notification panel */}
      <div
        className={`light-surface fixed top-0 right-0 w-[370px] max-w-[100vw] h-[100dvh] bg-card2 border-l border-border z-[400] flex flex-col transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
        aria-hidden={!open}
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-3.5 border-b border-border flex items-center justify-between">
          <div className="text-[15px] font-bold text-foreground flex items-center gap-2">
            <i className="ti ti-bell text-lg text-accent2"> </i> Notifications 

            {unread > 0 && (
              <span className="bg-red text-white text-[13px] font-bold px-1.5 py-0.5 rounded-full">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </div>

          <button
            onClick={onClose}
            className="text-muted hover:text-foreground text-lg"
            aria-label="Close notifications"
          >
            ✕
          </button>
        </div>

        {/* Filter */}
        <div className="flex gap-1 px-3 pt-3 pb-2 border-b border-border">
          {(
            [
              ['all', 'All'],
              ['unread', 'Unread'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={`px-2.5 py-1 rounded-md text-xs ${
                filter === value
                  ? 'bg-accent/20 text-accent2 font-medium'
                  : 'text-muted hover:bg-card'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Notifications */}
        <div className="flex-1 overflow-y-auto p-2">
          {list.length === 0 ? (
            <div className="text-center text-muted py-10">
              <div className="text-3xl mb-2"><i className="ti ti-bell-off size40"></i></div>
              <p className="text-sm">No notifications</p>
            </div>
          ) : (
            list.map((n) => (
              <div
                key={n.id}
                className={`bg-card border rounded-lg px-3.5 py-3 mb-1.5 ${
                  n.read
                    ? 'border-border'
                    : 'border-accent/40 bg-accent/5'
                }`}
              >
                <div className="flex items-start gap-2">
                  {/* Notification icon */}
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 ${
                      COLORS[n.type ?? ''] || COLORS.general
                    }`}
                  >
                    {ICONS[n.type ?? ''] || ICONS.general}
                  </div>

                  {/* Notification content */}
                  <div
                    className="flex-1 min-w-0 cursor-pointer"
                    onClick={() => !n.read && markAsRead(n.id)}
                  >
                    <div className="text-[13px] font-semibold text-foreground">
                      {n.title}
                    </div>

                    <div className="text-xs text-muted mt-0.5 leading-snug">
                      {n.msg}
                    </div>

                    <div className="text-[13px] text-muted mt-1.5">
                      {n.time
                        ? new Date(n.time).toLocaleString()
                        : ''}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>,
    document.body
  );
}
