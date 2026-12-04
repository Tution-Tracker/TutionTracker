export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyStudentRequest } from '@/lib/serverAuth';

// GET — the tutor's public contact details (from the admin profile screen),
// for the "Tutor info" popup. adminProfiles is admin-only in Firestore rules
// (it also holds private fields), so students get just these fields through
// this route.
export async function GET(request: Request) {
  const decoded = await verifyStudentRequest(request);
  if (!decoded) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });

  try {
    const snap = await adminDb.collection('adminProfiles').limit(1).get();
    if (snap.empty) return NextResponse.json({ tutor: null });
    const p = snap.docs[0].data();
    const places = (Array.isArray(p.places) ? p.places : []).map((pl) => ({
      id: String(pl.id || ''),
      name: String(pl.name || ''),
      address: String(pl.address || ''),
      notes: String(pl.notes || ''),
    }));
    return NextResponse.json({
      tutor: {
        name: p.name || '',
        title: p.title || '',
        phone: p.phone || '',
        email: p.contactEmail || '',
        address: p.address || '',
        places,
      },
    });
  } catch (e) {
    console.error('[student-tutor]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not load tutor details.' }, { status: 500 });
  }
}
