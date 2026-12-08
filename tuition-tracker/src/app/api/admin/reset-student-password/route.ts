export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/serverAuth';

// POST { studentId } — admin only.
// Deletes the student's stored password, so the next sign-in is email + NIC
// again (after which the student portal asks them to choose a new password).
// Also signs the student out everywhere by revoking their refresh tokens.
export async function POST(request: Request) {
  const admin = await verifyAdminRequest(request);
  if (!admin) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });

  let body: { studentId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const studentId = String(body.studentId || '').trim();
  if (!studentId || studentId.length > 200) {
    return NextResponse.json({ error: 'Missing student.' }, { status: 400 });
  }

  try {
    const studentRef = adminDb.collection('students').doc(studentId);
    const snap = await studentRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }

    await adminDb.collection('studentCredentials').doc(studentId).delete();
    await studentRef.update({
      passwordSetAt: FieldValue.delete(),
      passwordResetAt: new Date().toISOString(),
    });

    try {
      await adminAuth.revokeRefreshTokens(studentId);
    } catch {
      // The student has never signed in, so there is no Auth user to revoke.
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('[reset-student-password]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not reset the password.' }, { status: 500 });
  }
}