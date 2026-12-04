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
  arrayUnion,
  arrayRemove,
  type DocumentData,
} from 'firebase/firestore';

export interface StudentDoc {
  id: string;
  name: string;
  email?: string;
  nic?: string;
  phone?: string;
  parent?: string;
  school?: string;
  grade?: string;
  notes?: string;
  enrollDate?: string;
  classIds?: string[];
  billingStatus?: string;
  passwordSetAt?: string | number;
}

const studentsCol = collection(db, 'students');

/** Live subscription to all students, ordered by name. */
export function subscribeStudents(callback: (students: StudentDoc[]) => void) {
  const q = query(studentsCol, orderBy('name'));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as StudentDoc));
  });
}

export async function addStudent(data: DocumentData) {
  // classIds, email and nic always present so later queries/forms don't
  // have to guard against undefined.
  const ref = await addDoc(studentsCol, {
    classIds: [],
    email: '',
    nic: '',
    parent: '',
    school: '',
    grade: '',
    notes: '',
    billingStatus: 'none',
    ...data,
  });
  logActivity('student.create', {
    entityType: 'student', entityId: ref.id, entityName: data.name,
    summary: `Added student "${data.name}"`,
  });
  return ref;
}

export async function updateStudent(id: string, data: DocumentData) {
  await updateDoc(doc(db, 'students', id), data);
  const name = data.name || (await nameOf('students', id));
  // Never put NIC/email/phone values in the log — list only which fields changed.
  logActivity('student.update', {
    entityType: 'student', entityId: id, entityName: name,
    summary: `Edited student "${name}" (${Object.keys(data).join(', ')})`,
  });
}

export async function deleteStudent(id: string) {
  const name = await nameOf('students', id);
  await deleteDoc(doc(db, 'students', id));
  logActivity('student.delete', {
    entityType: 'student', entityId: id, entityName: name,
    summary: `Deleted student "${name}"`,
  });
  // Related fee/attendance/exam records are cleaned up as those
  // collections are introduced in later phases.
}

export async function enrollInClass(studentId: string, classId: string) {
  await updateDoc(doc(db, 'students', studentId), {
    classIds: arrayUnion(classId),
  });
  const [sn, cn] = await Promise.all([nameOf('students', studentId), nameOf('classes', classId)]);
  logActivity('student.enroll', {
    entityType: 'student', entityId: studentId, entityName: sn,
    summary: `Enrolled "${sn}" in "${cn}"`,
  });
}

export async function unenrollFromClass(studentId: string, classId: string) {
  await updateDoc(doc(db, 'students', studentId), {
    classIds: arrayRemove(classId),
  });
  const [sn, cn] = await Promise.all([nameOf('students', studentId), nameOf('classes', classId)]);
  logActivity('student.unenroll', {
    entityType: 'student', entityId: studentId, entityName: sn,
    summary: `Removed "${sn}" from "${cn}"`,
  });
}
