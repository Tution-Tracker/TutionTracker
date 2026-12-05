'use client';

// Class detail page — opened from the Classes list at /dashboard/classes/<classId>

// React tools: state, side effects (useEffect) and saved calculations (useMemo)
import { useEffect, useMemo, useState } from 'react';
// Next.js tools: Link (page navigation), useParams (reads the URL), useRouter (changes page from code)
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';

// Class functions from Firestore: live listeners, delete, and calendar date changes (plus types)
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
// Student functions: live student list, add a student to a class, remove a student from a class
import { subscribeStudents, enrollInClass, unenrollFromClass } from '@/lib/studentsApi';
// Attendance functions: live listener, save, cycle the status, and list a class's past sessions (plus types)
import {
  subscribeAllAttendance,
  saveAttendanceSession,
  nextAttStatus,
  sessionsForClass,
  type AttendanceMap,
  type StatusMap,
} from '@/lib/attendanceApi';
// Fee functions: live listener, work out a fee's status, make sure a fee record exists
import { subscribeFees, feeStatus, ensureFeeId } from '@/lib/feesApi';
// Date helpers: day and month names, today's date, and class schedule calculations
import {
  DAYS_FULL,
  MONTHS,
  todayStr,
  getClassDefaultDates,
  isClassScheduledOn,
} from '@/lib/dateUtils';

// Reusable components: popups, attendance grid, fee badge and payment popup
import ClassFormModal from '@/components/ClassFormModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import Modal from '@/components/Modal';
import StudentFormModal from '@/components/StudentFormModal';
import AttendanceGrid from '@/components/AttendanceGrid';
import FeeBadge from '@/components/FeeBadge';
import PaymentModal from '@/components/PaymentModal';
// Popup messages (success / error)
import { useToast } from '@/context/ToastContext';

// Types only (used for type checking, not at runtime)
import type { Student } from '@/types/student';
import type { FeeRecord } from '@/types';

/* ── small helpers ─────────────────────────────────────────────────── */

// The five tabs on this page
type Tab = 'students' | 'calendar' | 'attendance' | 'fees' | 'sessions';
// Tab names in display order (used to draw the tab buttons)
const TABS: Tab[] = ['students', 'calendar', 'attendance', 'fees', 'sessions'];

// Details of the calendar date the user clicked (used by the date popup)
type DateModalState = {
  dateStr: string;
  isDefault: boolean;
  isCancelled: boolean;
  isExtra: boolean;
};

// Returns the first letters of the first two words of a name, e.g. "Nimal Perera" gives "NP" (or "?" if empty)
function initials(name: string): string {
  // Everything below is what appears on the screen
  return (
    (name || '')
      .split(' ')
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?'
  );
}

// Adds a leading zero: 5 becomes "05" (used to build dates like 2026-05-09)
const pad2 = (n: number) => String(n).padStart(2, '0');

/* ── page ──────────────────────────────────────────────────────────── */

// The main page component for one class
export default function ClassDetailPage() {
  // 1) Which class? The [id] folder name becomes a URL param.
  const { id } = useParams<{ id: string }>();
  // Lets us change page from code (used after deleting the class)
  const router = useRouter();
  // Function that shows a popup message
  const { toast } = useToast();

  // 2) Data from Firestore (live subscriptions)
  // All classes (this class is picked out of the list below)
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  // All students (the ones in this class are filtered out below)
  const [students, setStudents] = useState<Student[]>([]);
  // Cancelled and extra dates for every class, keyed by class id
  const [schedules, setSchedules] = useState<SchedulesMap>({});
  // Saved attendance for all classes, keyed by classId__date
  const [attendanceMap, setAttendanceMap] = useState<AttendanceMap>({});
  // All fee records
  const [fees, setFees] = useState<FeeRecord[]>([]);

  // 3) UI state
  // Which tab is open
  const [tab, setTab] = useState<Tab>('students');

  // Is the edit-class form open?
  const [editOpen, setEditOpen] = useState(false);
  // Is the delete-class confirmation open?
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  // Is the new-student form open?
  const [newStudentOpen, setNewStudentOpen] = useState(false);
  // Id of the student chosen in the "Add existing student" dropdown
  const [existingToAdd, setExistingToAdd] = useState('');
  // Id of the student waiting for "Remove" confirmation (null = none)
  const [unenrollId, setUnenrollId] = useState<string | null>(null);

  // Year and month shown in the calendar tab (start at the current month)
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  // The clicked calendar date (null = popup closed)
  const [dateModal, setDateModal] = useState<DateModalState | null>(null);

  // Date chosen on the attendance tab (starts as today)
  const [attDate, setAttDate] = useState(todayStr());
  // Editable attendance (student id to status) before it is saved
  const [attLocal, setAttLocal] = useState<StatusMap>({});
  // True when there are unsaved attendance changes
  const [attDirty, setAttDirty] = useState(false);
  // True while attendance is being saved
  const [attSaving, setAttSaving] = useState(false);

  // The fee record being paid (null = payment popup closed)
  const [payFee, setPayFee] = useState<FeeRecord | null>(null);
  // The student who is paying
  const [payFeeStudent, setPayFeeStudent] = useState<Student | null>(null);

  // Start the live Firestore listeners when the page opens
  useEffect(() => {
    const unsubs = [
      subscribeClasses(setClasses),
      subscribeStudents((list) => setStudents(list as unknown as Student[])),
      subscribeAllSchedules(setSchedules),
      subscribeAllAttendance(setAttendanceMap),
      subscribeFees(setFees),
    ];
    // Cleanup: stop all listeners when leaving the page
    return () => unsubs.forEach((u) => u());
  }, []);

  // 4) Values worked out from the data
  // The class being shown (found by its id)
  const cls = useMemo(() => classes.find((c) => c.id === id), [classes, id]);
  // Students who are enrolled in this class
  const enrolled = useMemo(
    () => students.filter((s) => s.classIds?.includes(id)),
    [students, id]
  );
  // Students not yet in this class (for the "Add existing student" dropdown)
  const unenrolledStudents = useMemo(
    () => students.filter((s) => !s.classIds?.includes(id)),
    [students, id]
  );
  // This class's cancelled and extra dates (empty lists if it has none)
  const sched = schedules[id] || { cancelled: [], extra: [] };

  // Attendance for the chosen date. When the date/class/saved data changes,
  // reset the editable copy.
  // We compare a JSON string (not the object) because every Firestore update
  // rebuilds the whole map; the string only changes when THIS session changes,
  // so unsaved taps are not wiped by unrelated updates.
  // Saved attendance for this class on the chosen date (empty if none yet)
  const savedAtt = attendanceMap[`${id}__${attDate}`] || {};
  // Turn it into text so we can tell when it really changed
  const savedAttKey = JSON.stringify(savedAtt);
  // Copy the saved attendance into the editable state whenever the date, class or saved data changes
  useEffect(() => {
    setAttLocal(JSON.parse(savedAttKey) as StatusMap);
    setAttDirty(false);
  }, [attDate, id, savedAttKey]);

  /* ── actions ── */

  // Delete this class, then go back to the Classes list
  async function handleDeleteClass() {
    try {
      await deleteClass(id, enrolled);
      toast('Class deleted', 'amber');
      router.replace('/dashboard/classes');
    } catch {
      toast('Could not delete class', 'red');
    }
  }

  // Enroll the student chosen in the dropdown into this class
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

  // Remove the confirmed student from this class only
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
  // (Runs the given calendar action, shows a message, then closes the date popup)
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

  // Tapping a student moves them to the next attendance status
  function handleCycleAtt(studentId: string) {
    setAttLocal((prev) => ({ ...prev, [studentId]: nextAttStatus(prev[studentId]) }));
    setAttDirty(true);
  }

  // Mark every enrolled student as present
  function handleMarkAllPresent() {
    const next: StatusMap = {};
    enrolled.forEach((s) => (next[s.id] = 'present'));
    setAttLocal(next);
    setAttDirty(true);
  }

  // Save the attendance for the chosen date to Firestore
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
  // Fee records for this class only
  const classFees = fees.filter((f) => f.classId === id);
  // This month as "YYYY-MM", e.g. 2026-12
  const currentMonth = `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}`;
  // Months that have fee records (no repeats, newest first)
  const feeMonths = [...new Set(classFees.map((f) => f.month))].sort().reverse();
  // Make sure the current month is always one of the table columns
  const feeMonthsWithCurrent = feeMonths.includes(currentMonth)
    ? feeMonths
    : [currentMonth, ...feeMonths];

  // Finds one student's fee record for one month (undefined if none)
  const feeForCell = (studentId: string, month: string) =>
    classFees.find((f) => f.studentId === studentId && f.month === month);

  // Open the payment popup for a student's fee this month (creates the fee record if needed)
  async function openPayFor(student: Student) {
    if (!cls) return;
    // Free students have no fee to collect
    if (student.billingStatus === 'free') {
      toast('This student is marked Free — no fee to collect', 'amber');
      return;
    }
    // Use this month's fee record if it exists, otherwise create one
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

  // Show a message until the class loads (or if the id in the URL is wrong)
  if (!cls) {
    return (
      <div className="card text-sm text-muted">
        Loading, or this class doesn&apos;t exist.
      </div>
    );
  }

  /* ── calendar maths (needs cls, so after the guard above) ── */

  // "YYYY-MM" text of the shown month, used to match dates
  const monthPrefix = `${calYear}-${pad2(calMonth + 1)}`;
  // Dates this class normally meets in the shown month
  const defaultDates = getClassDefaultDates(cls.day, calYear, calMonth);
  // Weekday of the 1st (0 = Sunday), so we know how many empty cells to put first
  const firstWeekday = new Date(calYear, calMonth, 1).getDay();
  // Number of days in the shown month
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  // Calendar cells: empty ones (null) first, then one per day (d = day number, ds = full date text)
  const cells: ({ d: number; ds: string } | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push({ d, ds: `${monthPrefix}-${pad2(d)}` });

  // Cancelled dates in the shown month
  const cancelledThisMonth = sched.cancelled.filter((d) => d.startsWith(monthPrefix));
  // Extra dates in the shown month
  const extraThisMonth = sched.extra.filter((d) => d.startsWith(monthPrefix));

  // Move the calendar forward or back by some months (the year changes automatically)
  function shiftMonth(delta: number) {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  }

  /* ── attendance maths ── */

  // Number of students marked present
  const presentCount = enrolled.filter((s) => attLocal[s.id] === 'present').length;
  // Everyone not present counts as absent
  const absentCount = enrolled.length - presentCount;
  // Is a class scheduled on the chosen date?
  const isScheduledOnDate = isClassScheduledOn(cls, schedules, attDate);
  // Block attendance marking if the class is archived or has no session that day
  const attendanceLocked = !!cls.archived || !isScheduledOnDate;
  // Saved attendance sessions of this class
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
          {/* Class name, with an Archived badge if archived */}
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            {cls.name}
            {cls.archived && (
              <span className="rounded-full bg-amber/15 px-2.5 py-0.5 text-xs font-medium text-amber">
                Archived
              </span>
            )}
          </h1>
          {/* Class summary: day, time, duration, venue and monthly fee */}
          <div className="mt-1 text-sm text-muted">
            {cls.day} · {cls.time} · {cls.duration || 90} min · {cls.venue || 'No venue'} · LKR{' '}
            {Number(cls.fee || 0).toLocaleString()}/month
          </div>
        </div>
        {/* Edit and Delete buttons */}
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

      {/* Warning banner for archived classes */}
      {cls.archived && (
        <div className="mb-4 rounded-lg border border-amber/25 bg-amber/10 px-4 py-3 text-sm text-amber">
          This class is archived — attendance marking and fee tracking are frozen. Past data is
          still viewable.
        </div>
      )}

      {/* Tabs */}
      <div className="mb-4 flex w-fit gap-0.5 rounded-lg border border-border bg-card2 p-1">
        {/* One button per tab; the open tab is highlighted */}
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
          {/* Top bar: create a new student, or add an existing one */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setNewStudentOpen(true)}
            >
              + New student
            </button>
            {/* Dropdown of students not yet in this class, and the Add button */}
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

          {/* Table of the students enrolled in this class */}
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
                {/* Empty message, or one row per enrolled student */}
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
                        {/* Avatar circle with initials, then the name and school/grade */}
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
                      {/* Email and phone (a dash if missing) */}
                      <td className="px-3 py-2.5 text-xs text-muted">{s.email || '—'}</td>
                      <td className="px-3 py-2.5 text-xs text-muted">{s.phone || '—'}</td>
                      {/* View opens the student's page; Remove asks for confirmation first */}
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
          {/* Month navigation: previous, month name, next */}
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

          {/* Summary badges: how many scheduled, cancelled and extra sessions this month */}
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

          {/* Calendar grid: weekday headings, then one button per day */}
          <div className="grid grid-cols-7 gap-1">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1 text-center text-[13px] font-semibold text-muted">
                {d}
              </div>
            ))}
            {/* One button per day, coloured by its status; clicking opens the date popup */}
            {cells.map((cell, i) => {
              // Empty cell before the 1st of the month
              if (!cell) return <div key={`empty-${i}`} />;
              const { d, ds } = cell;
              // Work out the status of this date
              const isDefault = defaultDates.includes(ds);
              const isCancelled = sched.cancelled.includes(ds);
              const isExtra = sched.extra.includes(ds);
              // Pick the colour: cancelled first, then extra, then normally scheduled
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

          {/* Colour legend */}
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
          {/* Top bar: date picker, present/absent counts and action buttons */}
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
              {/* These buttons only show when attendance can be marked */}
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

          {/* Warning when no class is scheduled on the chosen date, with a quick fix button */}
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

          {/* Grid where each student's status is tapped to change it */}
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
          {/* Table title */}
          <div className="p-4 pb-3 text-[14px] font-semibold text-foreground">
            Monthly fee status
          </div>
          {/* Empty message, or the fee table (one row per student, one column per month) */}
          {enrolled.length === 0 ? (
            <div className="py-9 text-center text-muted">No students enrolled yet.</div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border text-left text-[13px] uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Student</th>
                  {/* One column heading per month */}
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
                    {/* Free students show a badge; other students show a fee badge for each month */}
                    {s.billingStatus === 'free' ? (
                      <td colSpan={feeMonthsWithCurrent.length} className="px-3 py-2.5">
                        <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-accent2">
                          Free card student
                        </span>
                      </td>
                    ) : (
                      feeMonthsWithCurrent.map((m) => {
                        // Fee record for this student and month (may not exist)
                        const f = feeForCell(s.id, m);
                        return (
                          <td key={m} className="px-3 py-2.5 text-[13px]">
                            {/* Clickable fee badge if a record exists, otherwise a dash */}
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
                      {/* Pay button (not shown for free students or archived classes) */}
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
          {/* Title with the number of sessions */}
          <div className="mb-3 text-[14px] font-semibold text-foreground">
            Session log ({pastSessions.length})
          </div>
          {/* Empty message, or one card per past session */}
          {pastSessions.length === 0 ? (
            <div className="py-7 text-center text-sm text-muted">No sessions recorded yet.</div>
          ) : (
            <div className="flex flex-col gap-2">
              {pastSessions.map((s) => {
                // Number of students present in this session
                const p = Object.values(s.statusMap).filter((v) => v === 'present').length;
                // The rest count as absent
                const a = enrolled.length - p;
                return (
                  <div key={s.date} className="rounded-lg border border-border bg-card2 px-4 py-3">
                    {/* Session date (click to open it in the Attendance tab) and the present/absent counts */}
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
                    {/* Each student's status in this session */}
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {enrolled.map((st) => {
                        // True if this student was present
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

      {/* New-student form popup, with this class already selected */}
      <StudentFormModal
        open={newStudentOpen}
        onClose={() => setNewStudentOpen(false)}
        student={null}
        allStudents={students}
        classes={classes}
        defaultClassId={id}
      />

      {/* Fee payment popup */}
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

      {/* Confirm deleting the whole class */}
      <ConfirmDialog
        open={deleteConfirm}
        title="Delete class?"
        message="Students will be unenrolled. Their fee/attendance records remain."
        onCancel={() => setDeleteConfirm(false)}
        onConfirm={handleDeleteClass}
      />

      {/* Confirm removing one student from this class */}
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
        {/* Only show the content when a date is selected */}
        {dateModal && (
          <div className="flex flex-col gap-2.5">
            {/* Weekday name and the date's current status */}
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

            {/* Cancelled date: offer to restore the class */}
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

            {/* Normal scheduled date: offer to cancel the class */}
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

            {/* Extra session: offer to remove it */}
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

            {/* Date with no class: offer to add an extra class */}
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