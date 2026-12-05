'use client';

// src/app/dashboard/classes/[id]/page.tsx
// Class detail page — opened from the Classes list at /dashboard/classes/<classId>

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';

import {
  subscribeClasses,
  subscribeAllSchedules,
  deleteClass,
  cancelClassDate,
  uncancelClassDate,
  addExtraClassDate,
  removeExtraClassDate,
  type ClassDoc,
  type SchedulesMap,
} from '@/lib/classesApi';
import { subscribeStudents, enrollInClass, unenrollFromClass } from '@/lib/studentsApi';
import {
  subscribeAllAttendance,
  saveAttendanceSession,
  nextAttStatus,
  sessionsForClass,
  type AttendanceMap,
  type StatusMap,
} from '@/lib/attendanceApi';
import { subscribeFees, feeStatus, ensureFeeId } from '@/lib/feesApi';
import {
  DAYS_FULL,
  MONTHS,
  todayStr,
  getClassDefaultDates,
  isClassScheduledOn,
} from '@/lib/dateUtils';

import ClassFormModal from '@/components/ClassFormModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import Modal from '@/components/Modal';
import StudentFormModal from '@/components/StudentFormModal';
import AttendanceGrid from '@/components/AttendanceGrid';
import FeeBadge from '@/components/FeeBadge';
import PaymentModal from '@/components/PaymentModal';
import { useToast } from '@/context/ToastContext';

import type { Student } from '@/types/student';
import type { FeeRecord } from '@/types';

/* ── small helpers ─────────────────────────────────────────────────── */

type Tab = 'students' | 'calendar' | 'attendance' | 'fees' | 'sessions';
const TABS: Tab[] = ['students', 'calendar', 'attendance', 'fees', 'sessions'];

type DateModalState = {
  dateStr: string;
  isDefault: boolean;
  isCancelled: boolean;
  isExtra: boolean;
};

function initials(name: string): string {
  return (
    (name || '')
      .split(' ')
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?'
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/* ── page ──────────────────────────────────────────────────────────── */

export default function ClassDetailPage() {
  // 1) Which class? The [id] folder name becomes a URL param.
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();

  // 2) Data from Firestore (live subscriptions)
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [schedules, setSchedules] = useState<SchedulesMap>({});
  const [attendanceMap, setAttendanceMap] = useState<AttendanceMap>({});
  const [fees, setFees] = useState<FeeRecord[]>([]);

  // 3) UI state
  const [tab, setTab] = useState<Tab>('students');

  const [editOpen, setEditOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const [newStudentOpen, setNewStudentOpen] = useState(false);
  const [existingToAdd, setExistingToAdd] = useState('');
  const [unenrollId, setUnenrollId] = useState<string | null>(null);

  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [dateModal, setDateModal] = useState<DateModalState | null>(null);

  const [attDate, setAttDate] = useState(todayStr());
  const [attLocal, setAttLocal] = useState<StatusMap>({});
  const [attDirty, setAttDirty] = useState(false);
  const [attSaving, setAttSaving] = useState(false);

  const [payFee, setPayFee] = useState<FeeRecord | null>(null);
  const [payFeeStudent, setPayFeeStudent] = useState<Student | null>(null);

  useEffect(() => {
    const unsubs = [
      subscribeClasses(setClasses),
      subscribeStudents((list) => setStudents(list as unknown as Student[])),
      subscribeAllSchedules(setSchedules),
      subscribeAllAttendance(setAttendanceMap),
      subscribeFees(setFees),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  // 4) Values worked out from the data
  const cls = useMemo(() => classes.find((c) => c.id === id), [classes, id]);
  const enrolled = useMemo(
    () => students.filter((s) => s.classIds?.includes(id)),
    [students, id]
  );
  const unenrolledStudents = useMemo(
    () => students.filter((s) => !s.classIds?.includes(id)),
    [students, id]
  );
  const sched = schedules[id] || { cancelled: [], extra: [] };

  // Attendance for the chosen date. When the date/class/saved data changes,
  // reset the editable copy.
  // We compare a JSON string (not the object) because every Firestore update
  // rebuilds the whole map; the string only changes when THIS session changes,
  // so unsaved taps are not wiped by unrelated updates.
  const savedAtt = attendanceMap[`${id}__${attDate}`] || {};
  const savedAttKey = JSON.stringify(savedAtt);
  useEffect(() => {
    setAttLocal(JSON.parse(savedAttKey) as StatusMap);
    setAttDirty(false);
  }, [attDate, id, savedAttKey]);

  /* ── actions ── */

  async function handleDeleteClass() {
    try {
      await deleteClass(id, enrolled);
      toast('Class deleted', 'amber');
      router.replace('/dashboard/classes');
    } catch {
      toast('Could not delete class', 'red');
    }
  }

  async function handleAddExisting() {
    if (!existingToAdd) return;
    try {
      await enrollInClass(existingToAdd, id);
      toast('Student added to class');
      setExistingToAdd('');
    } catch {
      toast('Could not enroll student', 'red');
    }
  }

  async function handleUnenroll() {
    if (!unenrollId) return;
    try {
      await unenrollFromClass(unenrollId, id);
      toast('Student removed', 'amber');
    } catch {
      toast('Could not update enrollment', 'red');
    } finally {
      setUnenrollId(null);
    }
  }

  // Calendar: one helper so every button handles errors the same way
  async function runDateAction(
    fn: () => Promise<unknown>,
    okMsg: string,
    tone?: 'amber' | 'red'
  ) {
    try {
      await fn();
      toast(okMsg, tone);
      setDateModal(null);
    } catch {
      toast('Could not update the calendar', 'red');
    }
  }

  function handleCycleAtt(studentId: string) {
    setAttLocal((prev) => ({ ...prev, [studentId]: nextAttStatus(prev[studentId]) }));
    setAttDirty(true);
  }

  function handleMarkAllPresent() {
    const next: StatusMap = {};
    enrolled.forEach((s) => (next[s.id] = 'present'));
    setAttLocal(next);
    setAttDirty(true);
  }

  async function handleSaveAtt() {
    if (!cls) return;
    setAttSaving(true);
    try {
      await saveAttendanceSession(id, attDate, attLocal, cls.name);
      toast('Attendance saved!');
      setAttDirty(false);
    } catch {
      toast('Could not save attendance', 'red');
    } finally {
      setAttSaving(false);
    }
  }

  // Fees
  const classFees = fees.filter((f) => f.classId === id);
  const currentMonth = `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}`;
  const feeMonths = [...new Set(classFees.map((f) => f.month))].sort().reverse();
  const feeMonthsWithCurrent = feeMonths.includes(currentMonth)
    ? feeMonths
    : [currentMonth, ...feeMonths];

  const feeForCell = (studentId: string, month: string) =>
    classFees.find((f) => f.studentId === studentId && f.month === month);

  async function openPayFor(student: Student) {
    if (!cls) return;
    if (student.billingStatus === 'free') {
      toast('This student is marked Free — no fee to collect', 'amber');
      return;
    }
    const existing = feeForCell(student.id, currentMonth);
    if (existing) {
      setPayFee(existing);
    } else {
      const feeId = await ensureFeeId(fees, student, id, currentMonth, cls.fee);
      if (!feeId) return;
      setPayFee({
        id: feeId,
        studentId: student.id,
        classId: id,
        month: currentMonth,
        amount: cls.fee,
        paid: 0,
      });
    }
    setPayFeeStudent(student);
  }

  /* ── loading / not found ── */

  if (!cls) {
    return (
      <div className="card text-sm text-muted">
        Loading, or this class doesn&apos;t exist.
      </div>
    );
  }

  /* ── calendar maths (needs cls, so after the guard above) ── */

  const monthPrefix = `${calYear}-${pad2(calMonth + 1)}`;
  const defaultDates = getClassDefaultDates(cls.day, calYear, calMonth);
  const firstWeekday = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const cells: ({ d: number; ds: string } | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push({ d, ds: `${monthPrefix}-${pad2(d)}` });

  const cancelledThisMonth = sched.cancelled.filter((d) => d.startsWith(monthPrefix));
  const extraThisMonth = sched.extra.filter((d) => d.startsWith(monthPrefix));

  function shiftMonth(delta: number) {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  }

  /* ── attendance maths ── */

  const presentCount = enrolled.filter((s) => attLocal[s.id] === 'present').length;
  const absentCount = enrolled.length - presentCount;
  const isScheduledOnDate = isClassScheduledOn(cls, schedules, attDate);
  const attendanceLocked = !!cls.archived || !isScheduledOnDate;
  const pastSessions = sessionsForClass(attendanceMap, id);

  /* ── render ── */

  return (
    <div>
      {/* Breadcrumb */}
      <div className="mb-4 text-sm text-muted">
        <Link href="/dashboard/classes" className="text-accent2 hover:underline">
          Classes
        </Link>
        <span className="mx-1">›</span>
        {cls.name}
      </div>

      {/* Title row */}
      <div className="mb-4 flex items-start justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            {cls.name}
            {cls.archived && (
              <span className="rounded-full bg-amber/15 px-2.5 py-0.5 text-xs font-medium text-amber">
                Archived
              </span>
            )}
          </h1>
          <div className="mt-1 text-sm text-muted">
            {cls.day} · {cls.time} · {cls.duration || 90} min · {cls.venue || 'No venue'} · LKR{' '}
            {Number(cls.fee || 0).toLocaleString()}/month
          </div>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            className="btn btn-outline px-2.5 py-1.5 text-xs"
            onClick={() => setEditOpen(true)}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-danger px-2.5 py-1.5 text-xs"
            onClick={() => setDeleteConfirm(true)}
          >
            Delete
          </button>
        </div>
      </div>

      {cls.archived && (
        <div className="mb-4 rounded-lg border border-amber/25 bg-amber/10 px-4 py-3 text-sm text-amber">
          This class is archived — attendance marking and fee tracking are frozen. Past data is
          still viewable.
        </div>
      )}

      {/* Tabs */}
      <div className="mb-4 flex w-fit gap-0.5 rounded-lg border border-border bg-card2 p-1">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-md px-3.5 py-1.5 text-sm capitalize ${
              tab === t ? 'bg-accent/20 font-medium text-accent2' : 'text-muted'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* ───────── Students tab ───────── */}
      {tab === 'students' && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setNewStudentOpen(true)}
            >
              + New student
            </button>
            <div className="flex items-center gap-1.5">
              <select
                className="rounded-lg border border-border bg-card2 px-2.5 py-1.5 text-sm text-foreground"
                value={existingToAdd}
                onChange={(e) => setExistingToAdd(e.target.value)}
              >
                <option value="">+ Add existing student…</option>
                {unenrolledStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleAddExisting}
                disabled={!existingToAdd}
              >
                Add
              </button>
            </div>
          </div>

          <div className="card overflow-x-auto !p-0">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border text-left text-[13px] uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Student</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5">Phone</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {enrolled.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-[13px] text-muted">
                      No students enrolled yet.
                    </td>
                  </tr>
                ) : (
                  enrolled.map((s) => (
                    <tr key={s.id} className="border-b border-border/60 last:border-none">
                      <td className="px-3 py-2.5 text-[13px]">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/20 text-xs font-bold text-accent2">
                            {initials(s.name)}
                          </div>
                          <div>
                            <div className="font-medium text-foreground">{s.name}</div>
                            <div className="text-[13px] text-muted">
                              {s.school || ''} {s.grade ? `· ${s.grade}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted">{s.email || '—'}</td>
                      <td className="px-3 py-2.5 text-xs text-muted">{s.phone || '—'}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex gap-1.5">
                          <Link
                            href={`/dashboard/students/${s.id}`}
                            className="btn btn-outline px-2 py-1 text-xs"
                          >
                            View
                          </Link>
                          <button
                            type="button"
                            className="btn btn-danger px-2 py-1 text-xs"
                            onClick={() => setUnenrollId(s.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ───────── Calendar tab ───────── */}
      {tab === 'calendar' && (
        <div className="card">
          <div className="mb-2.5 flex items-center justify-between">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => shiftMonth(-1)}>
              ‹
            </button>
            <span className="text-sm font-semibold text-foreground">
              {MONTHS[calMonth]} {calYear}
            </span>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => shiftMonth(1)}>
              ›
            </button>
          </div>

          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-accent2">
              {defaultDates.length} scheduled
            </span>
            {cancelledThisMonth.length > 0 && (
              <span className="rounded-full bg-red/10 px-2.5 py-0.5 text-red">
                {cancelledThisMonth.length} cancelled
              </span>
            )}
            {extraThisMonth.length > 0 && (
              <span className="rounded-full bg-green/10 px-2.5 py-0.5 text-green">
                {extraThisMonth.length} extra
              </span>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1 text-center text-[13px] font-semibold text-muted">
                {d}
              </div>
            ))}
            {cells.map((cell, i) => {
              if (!cell) return <div key={`empty-${i}`} />;
              const { d, ds } = cell;
              const isDefault = defaultDates.includes(ds);
              const isCancelled = sched.cancelled.includes(ds);
              const isExtra = sched.extra.includes(ds);
              let tone = 'bg-card2 text-muted';
              if (isCancelled) tone = 'bg-red/10 text-red';
              else if (isExtra) tone = 'bg-amber/10 text-amber';
              else if (isDefault) tone = 'bg-accent/10 text-accent2';
              return (
                <button
                  type="button"
                  key={ds}
                  onClick={() => setDateModal({ dateStr: ds, isDefault, isCancelled, isExtra })}
                  className={`flex aspect-square items-center justify-center rounded-md border text-xs font-medium hover:opacity-80 ${
                    ds === todayStr() ? 'border-accent' : 'border-transparent'
                  } ${tone}`}
                >
                  {d}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-3 text-[13px] text-muted">
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded bg-accent/25" />Scheduled</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded bg-red/15" />Cancelled</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded bg-amber/20" />Extra</span>
          </div>
        </div>
      )}

      {/* ───────── Attendance tab ───────── */}
      {tab === 'attendance' && (
        <div className="card">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <input
              type="date"
              value={attDate}
              onChange={(e) => setAttDate(e.target.value)}
              className="rounded-lg border border-border bg-card2 px-2.5 py-1.5 text-sm text-foreground"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-green/15 px-2.5 py-0.5 text-xs text-green">
                {presentCount} present
              </span>
              <span className="rounded-full bg-red/15 px-2.5 py-0.5 text-xs text-red">
                {absentCount} absent
              </span>
              {!attendanceLocked && (
                <>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={handleMarkAllPresent}
                  >
                    All present
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleSaveAtt}
                    disabled={!attDirty || attSaving}
                  >
                    {attSaving ? 'Saving…' : attDirty ? 'Save' : 'Saved'}
                  </button>
                </>
              )}
            </div>
          </div>

          {!cls.archived && !isScheduledOnDate && (
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber/25 bg-amber/10 px-4 py-3 text-sm text-amber">
              <span>No class is scheduled on {attDate}. Add it to the calendar first.</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() =>
                  addExtraClassDate(id, attDate, cls.name, enrolled)
                    .then(() => toast('Added to calendar — you can mark attendance now'))
                    .catch(() => toast('Could not add to calendar', 'red'))
                }
              >
                + Add to calendar
              </button>
            </div>
          )}

          <AttendanceGrid
            students={enrolled}
            statusMap={attLocal}
            onCycle={handleCycleAtt}
            disabled={attendanceLocked}
          />
        </div>
      )}

      {/* ───────── Fees tab ───────── */}
      {tab === 'fees' && (
        <div className="card overflow-x-auto !p-0">
          <div className="p-4 pb-3 text-[14px] font-semibold text-foreground">
            Monthly fee status
          </div>
          {enrolled.length === 0 ? (
            <div className="py-9 text-center text-muted">No students enrolled yet.</div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border text-left text-[13px] uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Student</th>
                  {feeMonthsWithCurrent.map((m) => (
                    <th key={m} className="px-3 py-2.5">
                      {m}
                    </th>
                  ))}
                  <th className="px-3 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody>
                {enrolled.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 last:border-none">
                    <td className="px-3 py-2.5 text-[13px]">{s.name}</td>
                    {s.billingStatus === 'free' ? (
                      <td colSpan={feeMonthsWithCurrent.length} className="px-3 py-2.5">
                        <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-accent2">
                          Free card student
                        </span>
                      </td>
                    ) : (
                      feeMonthsWithCurrent.map((m) => {
                        const f = feeForCell(s.id, m);
                        return (
                          <td key={m} className="px-3 py-2.5 text-[13px]">
                            {f ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayFee(f);
                                  setPayFeeStudent(s);
                                }}
                              >
                                <FeeBadge status={feeStatus(f) ?? undefined} />
                              </button>
                            ) : (
                              <span className="text-xs text-muted">—</span>
                            )}
                          </td>
                        );
                      })
                    )}
                    <td className="px-3 py-2.5">
                      {s.billingStatus !== 'free' && !cls.archived && (
                        <button
                          type="button"
                          className="btn btn-success px-2 py-1 text-xs"
                          onClick={() => openPayFor(s)}
                        >
                          Pay
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ───────── Sessions tab ───────── */}
      {tab === 'sessions' && (
        <div className="card">
          <div className="mb-3 text-[14px] font-semibold text-foreground">
            Session log ({pastSessions.length})
          </div>
          {pastSessions.length === 0 ? (
            <div className="py-7 text-center text-sm text-muted">No sessions recorded yet.</div>
          ) : (
            <div className="flex flex-col gap-2">
              {pastSessions.map((s) => {
                const p = Object.values(s.statusMap).filter((v) => v === 'present').length;
                const a = enrolled.length - p;
                return (
                  <div key={s.date} className="rounded-lg border border-border bg-card2 px-4 py-3">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        className="text-sm font-semibold text-foreground hover:text-accent2"
                        onClick={() => {
                          setAttDate(s.date);
                          setTab('attendance');
                        }}
                      >
                        {s.date}
                      </button>
                      <div className="flex gap-1.5">
                        <span className="rounded-full bg-green/15 px-2 py-0.5 text-[13px] text-green">
                          {p}P
                        </span>
                        <span className="rounded-full bg-red/15 px-2 py-0.5 text-[13px] text-red">
                          {a}A
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {enrolled.map((st) => {
                        const present = s.statusMap[st.id] === 'present';
                        return (
                          <span key={st.id} className={present ? 'text-green' : 'text-red'}>
                            {st.name.split(' ')[0]}: {present ? 'Present' : 'Absent'}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ───────── Modals ───────── */}

      {/* Edit — reuses the same form modal as the Classes list page */}
      <ClassFormModal open={editOpen} onClose={() => setEditOpen(false)} classDoc={cls} />

      <StudentFormModal
        open={newStudentOpen}
        onClose={() => setNewStudentOpen(false)}
        student={null}
        allStudents={students}
        classes={classes}
        defaultClassId={id}
      />

      <PaymentModal
        open={payFee !== null}
        onClose={() => {
          setPayFee(null);
          setPayFeeStudent(null);
        }}
        fee={payFee}
        studentName={payFeeStudent?.name ?? ''}
        className={cls.name}
      />

      <ConfirmDialog
        open={deleteConfirm}
        title="Delete class?"
        message="Students will be unenrolled. Their fee/attendance records remain."
        onCancel={() => setDeleteConfirm(false)}
        onConfirm={handleDeleteClass}
      />

      <ConfirmDialog
        open={!!unenrollId}
        title="Remove student?"
        message="Remove this student from this class only."
        onCancel={() => setUnenrollId(null)}
        onConfirm={handleUnenroll}
      />

      {/* Calendar date actions (small, class-specific) */}
      <Modal
        open={!!dateModal}
        onClose={() => setDateModal(null)}
        title={dateModal ? dateModal.dateStr : ''}
      >
        {dateModal && (
          <div className="flex flex-col gap-2.5">
            <div className="text-sm text-muted">
              {DAYS_FULL[new Date(`${dateModal.dateStr}T00:00:00`).getDay()]} ·{' '}
              {dateModal.isCancelled
                ? 'Cancelled'
                : dateModal.isExtra
                  ? 'Extra session'
                  : dateModal.isDefault
                    ? 'Scheduled'
                    : 'No class'}
            </div>

            {dateModal.isCancelled && (
              <button
                type="button"
                className="btn btn-success"
                onClick={() =>
                  runDateAction(
                    () => uncancelClassDate(id, dateModal.dateStr, cls.name, enrolled),
                    `Class restored for ${dateModal.dateStr}`
                  )
                }
              >
                Restore class
              </button>
            )}

            {dateModal.isDefault && !dateModal.isCancelled && !dateModal.isExtra && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() =>
                  runDateAction(
                    () => cancelClassDate(id, dateModal.dateStr, cls.name, enrolled),
                    `Class cancelled for ${dateModal.dateStr}`,
                    'amber'
                  )
                }
              >
                Cancel this class
              </button>
            )}

            {dateModal.isExtra && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() =>
                  runDateAction(
                    () => removeExtraClassDate(id, dateModal.dateStr, cls.name, enrolled),
                    'Extra class removed',
                    'amber'
                  )
                }
              >
                Remove extra class
              </button>
            )}

            {!dateModal.isDefault && !dateModal.isExtra && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  runDateAction(
                    () => addExtraClassDate(id, dateModal.dateStr, cls.name, enrolled),
                    `Extra class added for ${dateModal.dateStr}`
                  )
                }
              >
                Add extra class
              </button>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}