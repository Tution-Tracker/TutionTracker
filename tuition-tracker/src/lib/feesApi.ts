import { logActivity, nameOf } from '@/lib/activityLog';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  orderBy,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { addStudentNotification } from '@/lib/studentNotificationsApi';
import { fmtMonth } from '@/lib/dateUtils';
import type { FeeRecord } from '@/types';

const feesCol = collection(db, 'fees');

/** Live subscription to all fee records. */
export function subscribeFees(callback: (fees: FeeRecord[]) => void) {
  const q = query(feesCol, orderBy('month', 'desc'));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FeeRecord));
  });
}

export function subscribeFeesForStudent(studentId: string, callback: (fees: FeeRecord[]) => void, firestore: Firestore = db) {
  const q = query(collection(firestore, 'fees'), where('studentId', '==', studentId));
  return onSnapshot(q, (snap) => {
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FeeRecord);
    rows.sort((a, b) => b.month.localeCompare(a.month));
    callback(rows);
  });
}

export const feeStatus = (f: FeeRecord | null | undefined) => (!f ? null : f.paid >= f.amount ? 'paid' : 'unpaid');

export const feeStatusColor = { paid: '#22c55e', unpaid: '#ef4444' };

export async function ensureFeesForMonth(
  month: string,
  classes: { id: string; archived?: boolean; fee: number }[],
  students: { id: string; classIds?: string[]; billingStatus?: string }[],
  existingFees: FeeRecord[]
) {
  const batch = writeBatch(db);
  let count = 0;
  classes
    .filter((c) => !c.archived)
    .forEach((c) => {
      students
        .filter((s) => s.classIds?.includes(c.id) && s.billingStatus !== 'free')
        .forEach((s) => {
          const exists = existingFees.some(
            (f) => f.studentId === s.id && f.classId === c.id && f.month === month
          );
          if (!exists) {
            const ref = doc(feesCol);
            batch.set(ref, {
              studentId: s.id,
              classId: c.id,
              month,
              amount: c.fee,
              paid: 0,
              paidDate: null,
              method: null,
              note: '',
            });
            count++;
          }
        });
    });
  if (count > 0) {
    await batch.commit();
    logActivity('fee.generate', {
      entityType: 'fee',
      summary: `Generated ${count} fee record(s) for ${month}`,
    });
  }
  return count;
}

export async function ensureFeeId(
  existingFees: FeeRecord[],
  student: { id: string; billingStatus?: string },
  classId: string,
  month: string,
  amount: number
) {
  if (student.billingStatus === 'free') return null;
  const found = existingFees.find((f) => f.studentId === student.id && f.classId === classId && f.month === month);
  if (found) return found.id;
  const ref = await addDoc(feesCol, {
    studentId: student.id,
    classId,
    month,
    amount,
    paid: 0,
    paidDate: null,
    method: null,
    note: '',
  });
  return ref.id;
}

export async function recordPayment(fee: FeeRecord, amountToAdd: number, date: string, method: string, note?: string) {
  const studentId = fee.studentId;
  if (!studentId) throw new Error('Cannot record payment for a fee without a student ID.');
  const newPaid = Math.min(fee.paid + amountToAdd, fee.amount);
  await updateDoc(doc(db, 'fees', fee.id), {
    paid: newPaid,
    paidDate: date,
    method,
    note: note || '',
  });
  const balance = fee.amount - newPaid;
  const studentName = await nameOf('students', studentId);
  logActivity('fee.payment', {
    entityType: 'fee', entityId: fee.id, entityName: studentName,
    summary: `Recorded payment of LKR ${Number(amountToAdd).toLocaleString('en-US')} from "${studentName}" for ${fee.month} (${method || 'no method'})`,
  });
  await addStudentNotification({
    studentId,
    type: 'fee',
    title: `Payment recorded — ${fmtMonth(fee.month)}`,
    msg:
      balance > 0
        ? `LKR ${amountToAdd.toLocaleString()} received. Remaining balance: LKR ${balance.toLocaleString()}.`
        : `LKR ${amountToAdd.toLocaleString()} received. This month is now fully paid — thank you!`,
  });
}
