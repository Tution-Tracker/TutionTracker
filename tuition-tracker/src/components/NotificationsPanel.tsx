'use client';

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { markNotifRead, deleteNotifications } from '@/lib/notificationsApi';
import { useToast } from '@/context/ToastContext';

export type NotificationType = 'weekly' | 'monthly' | 'class' | 'pay' | (string & {});

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  msg: string;
  time?: string | null;
  read: boolean;
}

export interface NotificationsPanelProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
}

type FilterType = 'all' | 'unread';

// Visual mappings by notification category
const ICONS: Record<string, string> = {
  weekly: '📈',
  monthly: '📊',
  class: '📅',
  pay: '💰',
};

const COLORS: Record<string, string> = {
  weekly: 'text-accent2 bg-accent/10',
  monthly: 'text-green bg-green/10',
  class: 'text-amber bg-amber/10',
  pay: 'text-green bg-green/10',
};

const FILTER_OPTIONS: readonly [FilterType, string][] = [
  ['all', 'All'],
  ['unread', 'Unread'],
];

// Format ISO timestamp into local date/time
function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString();
}

export default function NotificationsPanel({
  open,
  onClose,
  notifications,
}: NotificationsPanelProps) {
  const { toast } = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');

  // Filter notifications by active tab
  const list = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.read);
    return notifications;
  }, [notifications, filter]);

  // Selection helpers
  function toggleSelect(id: string): void {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function selectAll(all: boolean): void {
    setSelected(all ? list.map((n) => n.id) : []);
  }

  // Mark selected items (or all visible items if none selected) as read/unread
  async function markSelected(read: boolean): Promise<void> {
    const ids = selected.length ? selected : list.map((n) => n.id);
    if (!ids.length) return;
    await markNotifRead(ids, read);
    setSelected([]);
  }

  // Delete selected notifications
  async function deleteSelected(): Promise<void> {
    if (!selected.length) {
      toast('Select notifications first', 'amber');
      return;
    }
    await deleteNotifications(selected);
    setSelected([]);
  }

  // Skip portal rendering during SSR
  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 z-[350] transition-opacity ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />

      {/* Slide-over panel (portaled to body, so .light-surface is applied directly) */}
      <div
        className={`light-surface fixed top-0 right-0 w-[370px] max-w-[100vw] h-screen bg-card2 border-l border-border z-[400] flex flex-col transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header with unread badge */}
        <div className="px-4 pt-4 pb-3.5 border-b border-border flex items-center justify-between">
          <div className="text-[15px] font-bold text-white flex items-center gap-2">
            <img
              src="/sidebar/bell.png"
              alt="Notifications"
              className="w-5 h-5"
            />
            Notifications
            {notifications.some((n) => !n.read) && (
              <span className="bg-red text-white text-[13px] font-bold px-1.5 py-0.5 rounded-full">
                {notifications.filter((n) => !n.read).length}
              </span>
            )}
          </div>
          <button onClick={onClose} className="text-muted hover:text-slate-200 text-lg">
            ✕
          </button>
        </div>

        {/* Filter tabs */}
        <div className="flex gap-1 px-3 pt-3">
          {FILTER_OPTIONS.map(([v, label]) => (
            <button
              key={v}
              onClick={() => setFilter(v)}
              className={`px-2.5 py-1 rounded-md text-xs ${
                filter === v ? 'bg-accent/20 text-accent2 font-medium' : 'text-muted hover:bg-white/5'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Bulk action toolbar */}
        <div className="flex gap-1.5 px-3 py-2.5 border-b border-border flex-wrap">
          <button className="btn btn-outline btn-sm text-xs px-2 py-1" onClick={() => selectAll(true)}>
            <img
              src="/sidebar/select.png"
              alt="Select all"
              className="w-4 h-4"
            />
            Select all
          </button>
          <button className="btn btn-outline btn-sm text-xs px-2 py-1" onClick={() => selectAll(false)}>
            <img
              src="/sidebar/deselect.png"
              alt="Deselect all"
              className="w-4 h-4"
            />
            Deselect
          </button>
          <button className="btn btn-outline btn-sm text-xs px-2 py-1" onClick={() => markSelected(true)}>
            <img
              src="/sidebar/read.png"
              alt="Mark as read"
              className="w-4 h-4"
            />
            Read
          </button>
          <button className="btn btn-outline btn-sm text-xs px-2 py-1" onClick={() => markSelected(false)}>
            <img
              src="/sidebar/unread.png"
              alt="Mark as unread"
              className="w-4 h-4"
            />
            Unread
          </button>
          <button className="btn btn-danger text-xs px-2 py-1" onClick={deleteSelected}>
            <img
              src="/sidebar/delete.png"
              alt="Delete"
              className="w-4 h-4"
            />
            Delete
          </button>
        </div>

        {/* Notification list */}
        <div className="flex-1 overflow-y-auto p-2">
          {list.length === 0 ? (
            <div className="text-center text-muted py-10">
              <div className="text-3xl mb-2"><img
                src="/sidebar/no_notifications.png"
                alt="No notifications"
                className="w-10 h-10 mx-auto"
              /></div>
              <p className="text-sm">No notifications</p>
            </div>
          ) : (
            list.map((n) => (
              <div
                key={n.id}
                className={`bg-card border rounded-lg px-3.5 py-3 mb-1.5 ${
                  n.read ? 'border-border' : 'border-accent/40 bg-accent/5'
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    onClick={() => toggleSelect(n.id)}
                    className={`w-4 h-4 mt-0.5 rounded border shrink-0 flex items-center justify-center ${
                      selected.includes(n.id) ? 'bg-accent border-accent' : 'border-border'
                    }`}
                  >
                    {selected.includes(n.id) && <span className="text-white text-[13px]">✓</span>}
                  </button>
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 ${
                      COLORS[n.type] || 'bg-accent/10 text-accent2'
                    }`}
                  >
                    {ICONS[n.type] || '🔔'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold text-white">{n.title}</div>
                    <div className="text-xs text-muted mt-0.5 leading-snug">{n.msg}</div>
                    <div className="text-[13px] text-muted mt-1.5">{timeAgo(n.time)}</div>
                  </div>
                  <button
                    onClick={() => deleteNotifications([n.id])}
                    className="text-muted hover:text-red shrink-0"
                  >
                    ✕
                  </button>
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
