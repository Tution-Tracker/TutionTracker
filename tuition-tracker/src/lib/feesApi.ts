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
  type DocumentData,
  type QuerySnapshot,
} from 'firebase/firestore';
import { addStudentNotification } from '@/lib/studentNotificationsApi';
import { fmtMonth } from '@/lib/dateUtils';

const feesCol = collection(db, 'fees');

export interface FeeRecord extends DocumentData {
  id: string;
  studentId: string;
  classId: string;
  month: string;
  amount: number;
  paid: number;
  paidDate: string | null;
  method: string | null;
  note: string;
}

export interface ClassRecord {
  id: string;
  fee: number;
  archived?: boolean;
}

export interface StudentRecord {
  id: string;
  classIds?: string[];
  billingStatus?: string;
}

/** Live subscription to all fee records. */
export function subscribeFees(
  callback: (fees: FeeRecord[]) => void
): () => void {
  const q = query(feesCol, orderBy('month', 'desc'));

  return onSnapshot(q, (snap: QuerySnapshot<DocumentData>) => {
    callback(
      snap.docs.map(
        (d) =>
          ({
            id: d.id,
            ...d.data(),
          }) as FeeRecord
      )
    );
  });
}

/**
 * Live subscription scoped to one student's own fees.
 *
 * Pass `studentDb` from lib/firebaseStudent.js so the read happens under
 * the student's own Firebase Auth session.
 *
 * No orderBy combined with the where clause, so this never needs a
 * composite index — sorted client-side instead.
 */
export function subscribeFeesForStudent(
  studentId: string,
  callback: (fees: FeeRecord[]) => void,
  firestore = db
): () => void {
  const q = query(
    collection(firestore, 'fees'),
    where('studentId', '==', studentId)
  );

  return onSnapshot(q, (snap: QuerySnapshot<DocumentData>) => {
    const rows = snap.docs.map(
      (d) =>
        ({
          id: d.id,
          ...d.data(),
        }) as FeeRecord
    );

    rows.sort((a, b) => b.month.localeCompare(a.month));

    callback(rows);
  });
}

// Only two statuses are surfaced — paid or unpaid.
export const feeStatus = (
  f?: FeeRecord | null
): 'paid' | 'unpaid' | undefined => {
  if (!f) return undefined;

  return Number(f.paid) >= Number(f.amount) ? 'paid' : 'unpaid';
};

export const feeStatusColor: Record<'paid' | 'unpaid', string> = {
  paid: '#22c55e',
  unpaid: '#ef4444',
};

/**
 * Creates any missing fee records for `month` across all classes,
 * skipping archived classes and students marked billingStatus 'free'.
 */
export async function ensureFeesForMonth(
  month: string,
  classes: ClassRecord[],
  students: StudentRecord[],
  existingFees: FeeRecord[]
): Promise<number> {
  const batch = writeBatch(db);
  let count = 0;

  classes
    .filter((c) => !c.archived)
    .forEach((c) => {
      students
        .filter(
          (s) =>
            s.classIds?.includes(c.id) &&
            s.billingStatus !== 'free'
        )
        .forEach((s) => {
          const exists = existingFees.some(
            (f) =>
              f.studentId === s.id &&
              f.classId === c.id &&
              f.month === month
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

/**
 * Finds this month's fee for a student + class among already-loaded fees,
 * or creates it.
 *
 * Returns the fee id, or null if the student is fee-exempt.
 */
export async function ensureFeeId(
  existingFees: FeeRecord[],
  student: StudentRecord,
  classId: string,
  month: string,
  amount: number
): Promise<string | null> {
  if (student.billingStatus === 'free') return null;

  const found = existingFees.find(
    (f) =>
      f.studentId === student.id &&
      f.classId === classId &&
      f.month === month
  );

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

export type PaymentMethod = string | null;

/**
 * Records a payment against a fee and notifies the student.
 */
export async function recordPayment(
  fee: FeeRecord,
  amountToAdd: number,
  date: string,
  method: PaymentMethod,
  note?: string
): Promise<void> {
  const newPaid = Math.min(
    fee.paid + amountToAdd,
    fee.amount
  );

  await updateDoc(doc(db, 'fees', fee.id), {
    paid: newPaid,
    paidDate: date,
    method,
    note: note || '',
  });

  const balance = fee.amount - newPaid;

  const studentName = await nameOf(
    'students',
    fee.studentId
  );

  logActivity('fee.payment', {
    entityType: 'fee',
    entityId: fee.id,
    entityName: studentName,
    summary: `Recorded payment of LKR ${Number(
      amountToAdd
    ).toLocaleString('en-US')} from "${studentName}" for ${
      fee.month
    } (${method || 'no method'})`,
  });

  await addStudentNotification({
    studentId: fee.studentId,
    type: 'fee',
    title: `Payment recorded — ${fmtMonth(fee.month)}`,
    msg:
      balance > 0
        ? `LKR ${amountToAdd.toLocaleString()} received. Remaining balance: LKR ${balance.toLocaleString()}.`
        : `LKR ${amountToAdd.toLocaleString()} received. This month is now fully paid — thank you!`,
  });
}
