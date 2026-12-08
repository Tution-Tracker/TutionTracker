import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  writeBatch,
  getDoc,
  setDoc,
  type Firestore,
  type Unsubscribe,
  type DocumentReference,
  type DocumentData,
} from 'firebase/firestore';
import { localISO, localMonthStr, todayStr, fmtMonth, getAllClassesOnDate } from '@/lib/dateUtils';

export type NotificationType = 'weekly' | 'monthly' | 'class' | 'pay' | (string & {});

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  msg: string;
  time: string;
  read: boolean;
  studentId?: string | null;
  [key: string]: unknown;
}

export interface NewNotificationInput {
  type: NotificationType;
  title: string;
  msg: string;
  studentId?: string | null;
  time?: string;
  read?: boolean;
  [key: string]: unknown;
}

export interface FeeRecord {
  month: string;
  paid: number;
  amount: number;
  [key: string]: unknown;
}

export interface ScheduledClassItem {
  name: string;
  time?: string;
  venue?: string;
  [key: string]: unknown;
}

export interface AutoNotificationCheckParams {
  classes: Record<string, unknown>[];
  schedules: Record<string, unknown>[];
  fees: FeeRecord[];
  feeStatusFn: (fee: FeeRecord) => string;
}

const notifCol = collection(db, 'notifications');
const metaRef = doc(db, 'settings', 'notifState');

// Live subscription to tutor notifications, newest first
export function subscribeNotifications(
  callback: (notifications: NotificationItem[]) => void
): Unsubscribe {
  const q = query(notifCol, orderBy('time', 'desc'));
  return onSnapshot(q, (snap) => {
    callback(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
    );
  });
}

// Add a new notification document
export async function addNotification(
  data: NewNotificationInput,
  firestore: Firestore = db
): Promise<DocumentReference<DocumentData>> {
  return addDoc(collection(firestore, 'notifications'), {
    studentId: null,
    time: new Date().toISOString(),
    read: false,
    ...data,
  });
}

// Batch-update read status for notification IDs
export async function markNotifRead(ids: string[], read: boolean): Promise<void> {
  const batch = writeBatch(db);
  ids.forEach((id) => batch.update(doc(db, 'notifications', id), { read }));
  return batch.commit();
}

// Batch-delete notifications by ID
export async function deleteNotifications(ids: string[]): Promise<void> {
  const batch = writeBatch(db);
  ids.forEach((id) => batch.delete(doc(db, 'notifications', id)));
  return batch.commit();
}

// Generate weekly, monthly, and daily class notifications (deduped via Firestore)
export async function runAutoNotificationCheck({
  classes,
  schedules,
  fees,
  feeStatusFn,
}: AutoNotificationCheckParams): Promise<void> {
  const now = new Date();
  const today = todayStr();

  // Read last check timestamp to prevent duplicate alerts across devices
  const metaSnap = await getDoc(metaRef);
  const lastCheck = metaSnap.exists() ? (metaSnap.data().lastNotifCheck as string | undefined) ?? null : null;
  const lastCheckDate = lastCheck ? localISO(new Date(lastCheck)) : null;
  const lastCheckMonth = lastCheck ? localMonthStr(new Date(lastCheck)) : null;

  // Weekly report every Sunday
  const day = now.getDay(); // 0 = Sunday
  if (day === 0 && lastCheckDate !== today) {
    const overdue = fees.filter((f) => feeStatusFn(f) !== 'paid').length;
    await addNotification({
      type: 'weekly',
      title: `Weekly Report – ${today}`,
      msg: `This week: ${classes.length} active classes. ${overdue} students with overdue fees.`,
    });
  }

  // Monthly fee summary on the last day of the month
  const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  if (now.getDate() === lastDayOfMonth && lastCheckMonth !== today.slice(0, 7)) {
    const monthStr = today.slice(0, 7);
    const mf = fees.filter((f) => f.month === monthStr);
    const collected = mf.reduce((a, f) => a + f.paid, 0);
    const expected = mf.reduce((a, f) => a + f.amount, 0);
    await addNotification({
      type: 'monthly',
      title: `Monthly Report – ${fmtMonth(monthStr)}`,
      msg: `Collected LKR ${collected.toLocaleString()} of LKR ${expected.toLocaleString()} (${
        expected ? Math.round((collected / expected) * 100) : 0
      }%).`,
    });
  }

  // Daily reminders for classes scheduled today
  if (lastCheckDate !== today) {
    const todayClasses = getAllClassesOnDate(classes, schedules, today) as ScheduledClassItem[];
    for (const c of todayClasses) {
      await addNotification({
        type: 'class',
        title: `Class today: ${c.name}`,
        msg: `${c.name} is scheduled today at ${c.time} · ${c.venue || 'no venue set'}`,
      });
    }
  }

  // Persist check timestamp
  await setDoc(metaRef, { lastNotifCheck: now.toISOString() });
}
