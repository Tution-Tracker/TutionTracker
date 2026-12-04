import { logActivity, nameOf } from '@/lib/activityLog';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  type DocumentData,
} from 'firebase/firestore';

export type ExamDoc = { id: string } & DocumentData;

const examsCol = collection(db, 'exams');

export const EXAM_TYPES = [
  { id: 'mcq', label: 'MCQ', color: '#818cf8' },
  { id: 'essay', label: 'Essay', color: '#22c55e' },
  { id: 'structured', label: 'Structured', color: '#f59e0b' },
];

/** Live subscription to all exams, most recent date first. */
export function subscribeExams(callback: (exams: ExamDoc[]) => void) {
  const q = query(examsCol, orderBy('date', 'desc'));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function addExam(data: DocumentData) {
  const ref = await addDoc(examsCol, { marks: {}, ...data });
  logActivity('exam.create', {
    entityType: 'exam', entityId: ref.id, entityName: data.name,
    summary: `Created exam "${data.name}"`,
  });
  return ref;
}

export async function updateExam(id: string, data: DocumentData) {
  await updateDoc(doc(db, 'exams', id), data);
  const name = data.name || (await nameOf('exams', id));
  logActivity('exam.update', {
    entityType: 'exam', entityId: id, entityName: name,
    summary: `Edited exam "${name}" (${Object.keys(data).join(', ')})`,
  });
}

export async function deleteExam(id: string) {
  const name = await nameOf('exams', id);
  await deleteDoc(doc(db, 'exams', id));
  logActivity('exam.delete', {
    entityType: 'exam', entityId: id, entityName: name,
    summary: `Deleted exam "${name}"`,
  });
}

export async function saveExamMarks(id: string, marks?: Record<string, unknown> | null) {
  await updateDoc(doc(db, 'exams', id), { marks });
  const name = await nameOf('exams', id);
  logActivity('exam.marks', {
    entityType: 'exam', entityId: id, entityName: name,
    summary: `Saved marks for exam "${name}" (${Object.keys(marks || {}).length} students)`,
  });
}
