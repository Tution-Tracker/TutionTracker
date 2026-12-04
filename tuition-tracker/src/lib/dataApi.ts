import { db, auth } from '@/lib/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getCountFromServer,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { logActivity } from '@/lib/activityLog';

export interface ExportCollection {
  id: string;
  label: string;
}

/** Record counts keyed by collection id. */
export type CollectionCounts = Record<string, number>;

// Collections included in an export, with friendly labels for the UI.
export const EXPORT_COLLECTIONS: ExportCollection[] = [
  { id: 'students', label: 'Students' },
  { id: 'classes', label: 'Classes' },
  { id: 'classSchedule', label: 'Class schedules' },
  { id: 'attendance', label: 'Attendance registers' },
  { id: 'fees', label: 'Fee records' },
  { id: 'exams', label: 'Exams' },
  { id: 'notifications', label: 'Admin notifications' },
  { id: 'studentNotifications', label: 'Student notifications' },
  { id: 'settings', label: 'Settings' },
  { id: 'auditLogs', label: 'Activity log entries' },
];

// Wiped by "Delete all data". The activity log is permanent, and your admin
// profile / account are kept. Student password hashes (`studentCredentials`)
// are closed to browsers by firestore.rules, so they are neither exported
// (hashes never leave the server) nor deleted here — the delete step asks
// /api/admin/purge-student-credentials to remove them.
export const DELETABLE_COLLECTIONS = EXPORT_COLLECTIONS.filter((c) => c.id !== 'auditLogs');

/** Cheap server-side counts (no documents downloaded). */
export async function countCollections(): Promise<CollectionCounts> {
  const out: CollectionCounts = {};
  await Promise.all(
    EXPORT_COLLECTIONS.map(async (c) => {
      const snap = await getCountFromServer(collection(db, c.id));
      out[c.id] = snap.data().count;
    })
  );
  return out;
}

// Firestore Timestamps -> ISO strings so the JSON is readable and portable.
function plain(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') {
    const o: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => (o[k] = plain(v)));
    return o;
  }
  return value;
}

/** Reads everything and returns { json, bytes, counts }. Logs the export. */
export async function exportAllData(): Promise<{ json: string; bytes: number; counts: CollectionCounts }> {
  const data: Record<string, unknown> = {};
  const counts: CollectionCounts = {};
  for (const c of EXPORT_COLLECTIONS) {
    const snap = await getDocs(collection(db, c.id));
    const map: Record<string, unknown> = {};
    snap.docs.forEach((d) => (map[d.id] = plain(d.data())));
    data[c.id] = map;
    counts[c.id] = snap.size;
  }

  const uid = auth.currentUser?.uid;
  if (uid) {
    const p = await getDoc(doc(db, 'adminProfiles', uid));
    if (p.exists()) data.adminProfile = plain(p.data());
  }

  const payload = {
    app: 'TuitionTracker',
    exportedAt: new Date().toISOString(),
    counts,
    data,
  };
  const json = JSON.stringify(payload, null, 2);
  const bytes = new Blob([json]).size;

  logActivity('data.export', {
    entityType: 'data',
    summary: `Exported all data as JSON (${Object.values(counts).reduce((a, b) => a + b, 0)} records)`,
  });
  return { json, bytes, counts };
}

export function downloadJson(json: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Deletes every document in DELETABLE_COLLECTIONS. Returns per-collection counts. */
export async function deleteAllData(): Promise<CollectionCounts> {
  const deleted: CollectionCounts = {};
  for (const c of DELETABLE_COLLECTIONS) {
    const snap = await getDocs(collection(db, c.id));
    let n = 0;
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
      n += Math.min(400, snap.docs.length - i);
    }
    deleted[c.id] = n;
  }
  // Password hashes can only be removed by the server (Admin SDK).
  let purgeError: Error | null = null;
  try {
    const user = auth.currentUser;
    if (!user) throw new Error('Please sign in again.');
    const token = await user.getIdToken();
    const res = await fetch('/api/admin/purge-student-credentials', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not remove student passwords.');
    deleted.studentCredentials = data.deleted || 0;
  } catch (e) {
    purgeError = e instanceof Error ? e : new Error(String(e));
  }

  const total = Object.values(deleted).reduce((a, b) => a + b, 0);
  await logActivity('data.delete_all', {
    entityType: 'data',
    summary: purgeError
      ? `Deleted all data (${total} records removed; student passwords could not be removed)`
      : `Deleted all data (${total} records removed)`,
  });
  if (purgeError) throw purgeError;
  return deleted;
}
