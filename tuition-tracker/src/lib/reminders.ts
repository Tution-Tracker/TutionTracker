// Server-only — uses the Firebase Admin SDK, never import this from a
// 'use client' component. Called by the cron route (src/app/api/cron/
// reminders/route.js) and the tutor's manual "run now" admin route.
import { adminDb } from '@/lib/firebaseAdmin';
import { getAllClassesOnDate, fmtMonth } from '@/lib/dateUtils';
import { tomorrowStrInTZ, currentMonthStrInTZ, isLastDayOfMonthInTZ } from '@/lib/tzDate';

export interface ClassRecord {
  id: string;
  name: string;
  time: string;
  venue?: string;
  archived?: boolean;
  [key: string]: unknown;
}

export interface ClassSchedule {
  cancelled: string[];
  extra: unknown[];
  [key: string]: unknown;
}

export interface StudentRecord {
  id: string;
  classIds?: string[];
  billingStatus?: string;
  [key: string]: unknown;
}

export interface FeeRecord {
  id: string;
  studentId: string;
  classId: string;
  month: string;
  amount: number;
  paid?: number;
  [key: string]: unknown;
}

export interface StudentNotificationInput {
  studentId: string;
  type: 'class' | 'fee' | (string & {});
  dedupeKey: string;
  title: string;
  msg: string;
}

export interface ClassTomorrowRemindersResult {
  date: string;
  classesFound: number;
  notificationsSent: number;
}

export interface SendUnpaidFeeRemindersOptions {
  force?: boolean;
}

export type UnpaidFeeRemindersResult =
  | { skipped: true; reason: string }
  | { month: string; unpaidRecords: number; notificationsSent: number };

async function fetchAll<T extends { id: string }>(collectionName: string): Promise<T[]> {
  const snap = await adminDb.collection(collectionName).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
}

async function fetchAllSchedules(): Promise<Record<string, ClassSchedule>> {
  const snap = await adminDb.collection('classSchedule').get();
  const map: Record<string, ClassSchedule> = {};
  snap.docs.forEach((d) => {
    map[d.id] = { cancelled: [], extra: [], ...d.data() } as ClassSchedule;
  });
  return map;
}

/** Has this student already been sent a notification with this exact dedupe key? */
async function alreadyNotified(studentId: string, dedupeKey: string): Promise<boolean> {
  const snap = await adminDb
    .collection('studentNotifications')
    .where('studentId', '==', studentId)
    .where('dedupeKey', '==', dedupeKey)
    .limit(1)
    .get();
  return !snap.empty;
}

async function createStudentNotification(data: StudentNotificationInput): Promise<void> {
  await adminDb.collection('studentNotifications').add({
    time: new Date().toISOString(),
    read: false,
    ...data,
  });
}

/**
 * Reminds every student enrolled in a class that runs tomorrow. Safe to
 * call as often as you like — each student gets at most one reminder per
 * class per date thanks to the `dedupeKey`.
 */
export async function sendClassTomorrowReminders(): Promise<ClassTomorrowRemindersResult> {
  const tomorrow = tomorrowStrInTZ();
  const [classes, schedules, students] = await Promise.all([
    fetchAll<ClassRecord>('classes'),
    fetchAllSchedules(),
    fetchAll<StudentRecord>('students'),
  ]);

  const classesTomorrow: ClassRecord[] = getAllClassesOnDate(classes, schedules, tomorrow);
  let sent = 0;

  for (const c of classesTomorrow) {
    const enrolled = students.filter((s) => (s.classIds || []).includes(c.id));
    for (const s of enrolled) {
      const dedupeKey = `class-tomorrow:${c.id}:${tomorrow}`;
      if (await alreadyNotified(s.id, dedupeKey)) continue;
      await createStudentNotification({
        studentId: s.id,
        type: 'class',
        dedupeKey,
        title: `Class tomorrow: ${c.name}`,
        msg: `Reminder: ${c.name} is scheduled tomorrow (${tomorrow}) at ${c.time}${
          c.venue ? ` · ${c.venue}` : ''
        }.`,
      });
      sent++;
    }
  }

  return { date: tomorrow, classesFound: classesTomorrow.length, notificationsSent: sent };
}

/**
 * Reminds every student with an unpaid or partially-paid fee for the
 * current month. Only actually sends on the last day of the month unless
 * `force` is true (used by the tutor's manual "run now" test button).
 * Dedupe key is per fee-record+month, so re-running mid-month (e.g. after
 * a manual test) won't double-notify once the real run happens too.
 */
export async function sendUnpaidFeeReminders({
  force = false,
}: SendUnpaidFeeRemindersOptions = {}): Promise<UnpaidFeeRemindersResult> {
  if (!force && !isLastDayOfMonthInTZ()) {
    return { skipped: true, reason: 'not the last day of the month yet' };
  }

  const monthStr = currentMonthStrInTZ();
  const [fees, classes, students] = await Promise.all([
    fetchAll<FeeRecord>('fees'),
    fetchAll<ClassRecord>('classes'),
    fetchAll<StudentRecord>('students'),
  ]);
  const freeStudentIds = new Set(
    students.filter((s) => s.billingStatus === 'free').map((s) => s.id)
  );
  const archivedClassIds = new Set(classes.filter((c) => c.archived).map((c) => c.id));
  // Fee records are never created for free students or archived classes in
  // the first place, but a student can be switched to Free (or a class
  // archived) after records already exist — so filter here too rather than
  // nagging them about a fee that's since been waived.
  const unpaid = fees.filter(
    (f) =>
      f.month === monthStr &&
      (f.paid || 0) < f.amount &&
      !freeStudentIds.has(f.studentId) &&
      !archivedClassIds.has(f.classId)
  );

  let sent = 0;
  for (const f of unpaid) {
    const dedupeKey = `fee-reminder:${f.id}:${monthStr}`;
    if (await alreadyNotified(f.studentId, dedupeKey)) continue;
    const balance = f.amount - (f.paid || 0);
    const cls = classes.find((c) => c.id === f.classId);
    await createStudentNotification({
      studentId: f.studentId,
      type: 'fee',
      dedupeKey,
      title: `Unpaid fee reminder — ${fmtMonth(monthStr)}`,
      msg: `You have an outstanding balance of LKR ${balance.toLocaleString()} for ${
        cls ? cls.name : 'your class'
      } (${fmtMonth(monthStr)}). Please arrange payment with your tutor.`,
    });
    sent++;
  }

  return { month: monthStr, unpaidRecords: unpaid.length, notificationsSent: sent };
}
