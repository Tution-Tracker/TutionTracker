'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useStudentAuth } from '@/context/studentAuthentication';

function Guard({ children }: { children: ReactNode }) {
  const { studentId, loading } = useStudentAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !studentId) router.replace('/student-login');
  }, [loading, studentId, router]);

  if (loading || !studentId) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted text-sm">
        Loading…
      </div>
    );
  }

  return <div className="light-surface min-h-screen">{children}</div>;
}

export default function StudentLayout({ children }: { children: ReactNode }) {
  return <Guard>{children}</Guard>;
}
