export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyStudentRequest } from '@/lib/serverAuth';
import type { StudentExam } from '@/types';

// GET — returns ONLY the signed-in student's marks. Exam documents hold every
// student's marks in one map, and Firestore rules work per document, so
// students are not allowed to read `exams` directly. This route reads with
// the Admin SDK and strips everything except this student's own mark.
export async function GET(request: Request) {
  const decoded = await verifyStudentRequest(request);
  if (!decoded) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const studentId = decoded.uid;

  try {
    const studentSnap = await adminDb.collection('students').doc(studentId).get();
    if (!studentSnap.exists) return NextResponse.json({ exams: [] });
    const classIds = studentSnap.data()?.classIds || [];

    const snap = await adminDb.collection('exams').get();
    const exams: StudentExam[] = [];
    snap.docs.forEach((d) => {
      const e = d.data();
      const mark = e.marks ? e.marks[studentId] : undefined;
      if (!classIds.includes(e.classId)) return;
      if (mark === undefined || mark === null || mark === '' || Number.isNaN(Number(mark))) return;
      exams.push({
        id: d.id,
        name: e.name || 'Exam',
        classId: e.classId,
        type: e.type,
        date: e.date,
        maxMarks: Number(e.maxMarks) || 0,
        mark: Number(mark),
      });
    });
    exams.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return NextResponse.json({ exams });
  } catch (e) {
    console.error('[student-exams]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not load exam marks.' }, { status: 500 });
  }
}
