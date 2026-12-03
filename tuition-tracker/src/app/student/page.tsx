'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStudentAuth } from '@/context/studentAuthentication';
import { studentDb } from '@/lib/firebaseStudent';
import { subscribeClasses } from '@/lib/classesApi';
import { subscribeAllAttendance, studentAttRate, attRateFor, attColor } from '@/lib/attendanceApi';
import { subscribeFeesForStudent, feeStatus } from '@/lib/feesApi';
import { subscribeStudentNotifications } from '@/lib/studentNotificationsApi';
import { fetchMyExams } from '@/lib/studentApi';
import { EXAM_TYPES } from '@/lib/examsApi';
import ExamTypeChart from '@/components/student/ExamTypeChart';
import FeesSection from '@/components/student/FeesSection';
import TutorInfoModal from '@/components/student/TutorInfoModal';
import PasswordModal from '@/components/student/PasswordModal';
import StudentNotificationsPanel from '@/components/student/StudentNotificationsPanel';
import type { StudentExam, StudentNotification } from '@/types';

const ALL = 'all';
const PW_PROMPT_KEY = 'tt-pw-prompt-seen';

interface ClassDoc {
  id: string;
  name: string;
  day: string;
  time: string;
  venue?: string;
}

type AttendanceMap = Record<string, Record<string, string>>;
type StudentFees = Parameters<Parameters<typeof subscribeFeesForStudent>[1]>[0];

const initials = (n?: string | null) =>
  (n || '')
    .split(' ')
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase() || '?';

function Detail({ icon, label, value }: { icon: string; label: string; value?: string | null }) {
  return (
    <div className="flex items-start gap-2.5 min-w-0">
      <div className="w-8 h-8 rounded-lg bg-accent/10 text-accent2 flex items-center justify-center shrink-0">
        <i className={`ti ${icon}`} />
      </div>
      <div className="min-w-0">
        <div className="text-xs text-muted">{label}</div>
        <div className="text-sm text-foreground break-words">{value || '—'}</div>
      </div>
    </div>
  );
}

export default function StudentPage() {
  const router = useRouter();
  const { student, studentId, logout } = useStudentAuth();

  const [classes, setClasses] = useState<ClassDoc[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<AttendanceMap>({});
  const [fees, setFees] = useState<StudentFees>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [exams, setExams] = useState<StudentExam[]>([]);
  const [examsState, setExamsState] = useState<'loading' | 'ready' | 'error'>('loading');

  const [classFilter, setClassFilter] = useState(ALL);
  const [notifOpen, setNotifOpen] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    const u1 = subscribeClasses(setClasses, studentDb);
    const u2 = subscribeAllAttendance(setAttendanceMap, studentDb);
    const u3 = studentId ? subscribeFeesForStudent(studentId, setFees, studentDb) : () => {};
    const u4 = studentId ? subscribeStudentNotifications(studentId, setNotifications, studentDb) : () => {};
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [studentId]);

  const loadExams = useCallback(() => {
    fetchMyExams()
      .then((rows) => {
        setExams(rows);
        setExamsState('ready');
      })
      .catch(() => setExamsState((s) => (s === 'ready' ? s : 'error')));
  }, []);

  useEffect(() => {
    if (!studentId) return;
    loadExams();
    const onVisible = () => document.visibilityState === 'visible' && loadExams();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [studentId, loadExams]);

  const hasPassword = !!student?.passwordSetAt;

  useEffect(() => {
    if (!student || hasPassword) return;
    try {
      if (sessionStorage.getItem(PW_PROMPT_KEY)) return;
      sessionStorage.setItem(PW_PROMPT_KEY, '1');
    } catch {
      /* storage blocked — the banner below still shows */
    }
    setPwOpen(true);
  }, [student, hasPassword]);

  const myClasses = useMemo(
    () => classes.filter((c) => Array.isArray(student?.classIds) && student.classIds.includes(c.id)),
    [classes, student]
  );
  const multiClass = myClasses.length > 1;

  useEffect(() => {
    if (classFilter !== ALL && !myClasses.some((c) => c.id === classFilter)) setClassFilter(ALL);
  }, [myClasses, classFilter]);

  const inScope = useCallback((classId: string) => classFilter === ALL || classId === classFilter, [classFilter]);

  const scopedFees = useMemo(
    () => fees
      .filter((f) => inScope(f.classId))
      .map((f) => ({ ...f, method: f.method ?? undefined })),
    [fees, inScope]
  );
  const scopedExams = useMemo(() => exams.filter((e) => inScope(e.classId)), [exams, inScope]);

  const attRate = useMemo(() => {
    if (!student || !studentId) return null;
    return classFilter == null || classFilter === ALL
      ? studentAttRate(
          attendanceMap,
          studentId,
          Array.isArray(student.classIds)
            ? student.classIds.filter((id): id is string => typeof id === 'string')
            : []
        )
      : attRateFor(attendanceMap, studentId, classFilter);
  }, [attendanceMap, student, studentId, classFilter]);

  const overdue = useMemo(() => scopedFees.filter((f) => feeStatus(f) !== 'paid'), [scopedFees]);
  const owed = overdue.reduce((a, f) => a + (Number(f.amount) - Number(f.paid)), 0);

  const typeStats = useMemo(
    () =>
      EXAM_TYPES.map((t) => {
        const rows = scopedExams.filter((e) => e.type === t.id);
        const pcts = rows.filter((e) => e.maxMarks > 0).map((e) => (e.mark / e.maxMarks) * 100);
        const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null;
        return { ...t, rows, avg };
      }),
    [scopedExams]
  );

  const unread = notifications.filter((n) => !n.read).length;

  async function handleLogout() {
    await logout();
    router.replace('/student-login');
  }

  if (!student) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted text-sm">
        Loading your profile…
      </div>
    );
  }

  // Safe string helpers (student fields come through as unknown from auth)
  const studentName = (student.name as string | null | undefined) ?? '';
  const studentPhone = (student.phone as string | null | undefined) ?? null;
  const studentParent = (student.parent as string | null | undefined) ?? null;
  const studentSchool = (student.school as string | null | undefined) ?? null;
  const studentGrade = (student.grade as string | null | undefined) ?? null;
  const studentEmail = (student.email as string | null | undefined) ?? null;

  const firstName = studentName.split(' ')[0] || 'Student';
  const scoreColor = (v: number | null) =>
    v === null ? 'var(--muted-foreground)' : v >= 75 ? 'var(--green)' : v >= 50 ? 'var(--amber)' : 'var(--red)';

  return (
    <div className="min-h-screen bg-background">
      {/* Top bar */}

      <header className="sticky top-0 z-30 bg-nav/95 backdrop-blur border-b border-navBorder">
        <div className="max-w-5xl mx-auto h-14 px-4 flex items-center justify-between gap-3">
          {/* Logo / title */}
          <div className="flex items-center gap-2 font-bold text-foreground text-[15px] min-w-0">
            <span className="text-accent2 text-xl">        
              <img src="/icons/student.png" alt="logo" className="object-contain" style={{width: '1.5.rem', height: '1.5rem'}}/>
            </span>
            <span className="truncate" style={{ fontSize: '20px' }}>Student Portal</span>
          </div>

          {/* Header actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Notifications */}
            <button
              onClick={() => setNotifOpen(true)}
              aria-label={`Open notifications${unread ? `, ${unread} unread` : ''}`}
              className="relative w-10 h-10 rounded-lg bg-card border border-border text-foreground flex items-center justify-center hover:bg-card2 transition-colors"
            >
              <i className="ti ti-bell text-lg" />

              {unread > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[19px] h-[19px] px-1 rounded-full bg-red text-white text-[11px] font-bold flex items-center justify-center leading-none">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>

            {/* Tutor info */}
            <button
              className="btn btn-primary text-sm px-3 py-1.5"
              onClick={() => setTutorOpen(true)}
            >
              <i className="ti ti-address-book text-lg" />
              <span>Tutor info</span>
            </button>
          </div>
        </div>
      </header>


      <main className="max-w-5xl mx-auto px-4 pt-5 pb-28 flex flex-col gap-4">
        {/* Profile card */}
        <section className="card">
          <div className="flex items-start gap-3.5 flex-wrap sm:flex-nowrap">
            <div className="w-14 h-14 rounded-full bg-accent/20 text-accent2 flex items-center justify-center text-lg font-bold shrink-0">
              {initials(studentName)}
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-[19px] font-bold text-foreground leading-tight break-words">{studentName}</h1>
              <div className="text-sm text-muted mt-0.5">Welcome back, {firstName}!</div>
            </div>
            <div className="flex gap-2 w-full sm:w-auto flex-wrap">
              <button className="btn btn-outline text-sm px-3 py-1.5" onClick={() => setPwOpen(true)}>
                 {hasPassword ? 'Change password' : 'Set password'} <i className="ti ti-key text-lg" />
              </button>
              <button className="btn btn-danger text-sm px-3 py-1.5" onClick={handleLogout}>
                 Sign out <i className="ti ti-logout text-lg" />
              </button>
            </div>
          </div>

          {!hasPassword && (
            <div className="mt-4 flex items-center justify-between gap-3 flex-wrap bg-amber/10 border border-amber/30 rounded-lg px-3.5 py-2.5">
              <div className="text-sm text-foreground">
                <i className="ti ti-shield-lock text-amber text-lg" /> You&apos;re signing in with your NIC. Set a password to
                keep your account private.
              </div>
              <button className="btn btn-outline text-xs px-2.5 py-1" onClick={() => setPwOpen(true)}>
                Set password
              </button>
            </div>
          )}

          <div
            className="grid gap-x-6 gap-y-3.5 mt-5 pt-5 border-t border-border"
            style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}
          >
            <Detail icon="ti-phone text-lg" label="My number" value={studentPhone} />
            <Detail icon="ti-users text-lg" label="Parent number" value={studentParent} />
            <Detail
              icon="ti-school text-lg"
              label="School"
              value={[studentSchool, studentGrade].filter(Boolean).join(' · ') || null}
            />
            <Detail icon="ti-mail text-lg" label="Email" value={studentEmail} />
          </div>

          <div className="mt-5 pt-5 border-t border-border">
            <div className="text-[13px] font-semibold text-foreground mb-2 flex items-center gap-1.5">
              <i className="ti ti-books text-accent2 text-lg" /> My classes
            </div>
            {myClasses.length === 0 ? (
              <div className="text-sm text-muted">Not enrolled in any class yet.</div>
            ) : (
              <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
                {myClasses.map((c) => (
                  <div key={c.id} className="bg-card2 border border-border rounded-lg px-3.5 py-2.5">
                    <div className="text-sm font-semibold text-foreground">{c.name}</div>
                    <div className="text-[13px] text-muted mt-0.5">
                      {c.day} · {c.time}
                      {c.venue ? ` · ${c.venue}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Class filter — only if the student attends more than one class */}
        {multiClass && (
          <div className="flex items-center gap-2.5 flex-wrap">
            <label htmlFor="class-filter" className="text-sm text-muted flex items-center gap-1.5">
              <i className="ti ti-filter text-lg text-accent2" />
            </label>
            <select
              id="class-filter"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-1.5 bg-card border border-border rounded-lg text-sm text-foreground max-w-full"
            >
              <option value={ALL}>All my classes</option>
              {myClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Stats */}
        <section className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))' }}>
          <div className="card">
            <div className="text-[13px] uppercase tracking-wide text-muted mb-1">Attendance rate</div>
            <div className="text-2xl font-bold" style={{ color: attColor(attRate) }}>
              {attRate === null ? '—' : `${attRate}%`}
            </div>
          </div>
          <div className="card">
            <div className="text-[13px] uppercase tracking-wide text-muted mb-1">Class overdues</div>
            <div className="text-2xl font-bold" style={{ color: overdue.length ? 'var(--red)' : 'var(--green)' }}>
              {overdue.length}
            </div>
            <div className="text-[13px] text-muted mt-0.5">
              {overdue.length ? `LKR ${owed.toLocaleString()} owed` : 'All paid up'}
            </div>
          </div>
          {typeStats.map((t) => (
            <div key={t.id} className="card">
              <div className="text-[13px] uppercase tracking-wide text-muted mb-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full inline-block" style={{ background: t.color }} />
                {t.label} average
              </div>
              <div className="text-2xl font-bold" style={{ color: scoreColor(t.avg) }}>
                {t.avg === null ? '—' : `${t.avg}%`}
              </div>
              <div className="text-[13px] text-muted mt-0.5">
                {t.rows.length} {t.rows.length === 1 ? 'exam' : 'exams'}
              </div>
            </div>
          ))}
        </section>

        {/* Exam charts */}
        <section>
          <h2 className="text-[15px] font-semibold text-foreground mb-2.5 flex items-center gap-2">
            <i className="ti ti-chart-line text-accent2 text-lg" /> Exam marks
          </h2>
          {examsState === 'error' ? (
            <div className="card text-sm text-muted">
              Couldn&apos;t load your exam marks.{' '}
              <button className="text-accent2 hover:underline" onClick={loadExams}>
                Try again
              </button>
            </div>
          ) : (
            <div
              className="grid gap-3.5"
              style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))' }}
            >
              {typeStats.map((t) => (
                <div key={t.id} className="card">
                  <div className="text-sm font-semibold text-foreground mb-2.5 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: t.color }} />
                    {t.label}
                  </div>
                  {examsState === 'loading' ? (
                    <div className="h-[150px] flex items-center justify-center text-sm text-muted">Loading…</div>
                  ) : (
                    // Cast needed because EXAM_TYPES currently types id as string,
                    // while ExamTypeChart expects ExamTypeId
                    <ExamTypeChart type={t as any} exams={t.rows} />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Fees */}
        <FeesSection fees={scopedFees} classes={classes} classFilter={classFilter} />
      </main>

      <StudentNotificationsPanel open={notifOpen} onClose={() => setNotifOpen(false)} notifications={notifications} />
      <TutorInfoModal open={tutorOpen} onClose={() => setTutorOpen(false)} />
      <PasswordModal open={pwOpen} onClose={() => setPwOpen(false)} hasPassword={hasPassword} />
    </div>
  );
}