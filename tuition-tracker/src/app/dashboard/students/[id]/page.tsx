'use client';

// React tools: state, side effects (useEffect) and saved calculations (useMemo)
import { useEffect, useMemo, useState } from 'react';
// Link: navigation between pages
import Link from 'next/link';
// useParams: reads the student id from the URL
import { useParams } from 'next/navigation';
// Add / edit student form popup (reused here for Edit)
import StudentFormModal from '@/components/StudentFormModal';
// Firestore function: live student list
import { subscribeStudents } from '@/lib/studentsApi';
// Firestore function: live class list
import { subscribeClasses, type ClassDoc } from '@/lib/classesApi';
// Date helpers: turn date text into a date, and format a month
import { parseLocalDate, fmtMonth } from '@/lib/dateUtils';
// Attendance helpers: live listener, attendance percentages, colour for a percentage, and a class's sessions
import {
  subscribeAllAttendance,
  studentAttRate,
  attRateFor,
  attColor,
  sessionsForClass,
} from '@/lib/attendanceApi';
// Fee helpers: live listener, a fee's status (paid / unpaid), and the colour for each status
import { subscribeFees, feeStatus, feeStatusColor } from '@/lib/feesApi';
// Exam helpers: live exam list, and the list of exam types (name and colour)
import { subscribeExams, EXAM_TYPES } from '@/lib/examsApi';
// Reusable components: fee badge, payment popup, summary card, detail row and confirm popup
import FeeBadge from '@/components/FeeBadge';
import PaymentModal from '@/components/PaymentModal';
import StatCard from '@/components/StatCard';
import Detail from '@/components/Detail';
import ConfirmDialog from '@/components/ConfirmDialog';
// Popup messages (success / error)
import { useToast } from '@/context/ToastContext';
// The logged-in tutor (needed to call the admin API)
import { useAuth } from '@/context/Authentication';
// Student type (used for type checking only)
import type { Student } from '@/types/student';

// Returns the first letters of the first two words of a name, e.g. "Nimal Perera" gives "NP" (or "?" if empty)
function initials(name: string): string {
  return (
    name
      .split(' ')
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || '?'
  );
}

// Turns a date like "2026-03-05" into "5 Mar 2026" (a dash if empty)
function fmtDate(dateStr: string): string {
  if (!dateStr) return '—';
  return parseLocalDate(dateStr).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// { "classId__2026-03-05": { studentId: 'present' } }
// Attendance for all classes: the key is classId__date, the value is each student's status
type AttendanceMap = Record<string, Record<string, string>>;

// One fee record: a student's fee for one class in one month
type FeeRecord = {
  id: string;
  studentId: string;
  classId: string;
  month: string;
  amount: number;
  paid: number;
};

// One exam (marks holds each student's mark, by student id)
type ExamRecord = {
  id: string;
  name: string;
  classId: string;
  date: string;
  type?: string;
  maxMarks: number;
  marks?: Record<string, number | string | null>;
};

// One exam together with this student's mark and percentage
type ExamResult = {
  exam: ExamRecord;
  mark: number | null;
  percent: number | null;
};

// The three possible attendance statuses
type AttendanceStatus = 'present' | 'late' | 'absent';

// One row of the attendance history table
type AttendanceRow = {
  key: string;
  date: string;
  className: string;
  status: AttendanceStatus;
};

// Text shown for each status
const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: '✓ Present',
  late: '⏰ Late',
  absent: '✗ Absent',
};

// Colour used for each status (green, amber, red)
const STATUS_COLOR: Record<AttendanceStatus, string> = {
  present: '#22c55e',
  late: '#f59e0b',
  absent: '#ef4444',
};

// How many attendance rows to show before the "Show all" button
const HISTORY_PREVIEW = 10;

// The student profile page (/dashboard/students/<id>)
export default function StudentProfilePage() {
    // This student's id, taken from the URL
    const { id } = useParams<{ id: string }>();
  // The logged-in tutor
  const { user } = useAuth();
  // Function that shows a popup message
  const { toast } = useToast();
  // All students (this one is found by its id below)
  const [students, setStudents] = useState<Student[]>([]);
  // All classes
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  // Attendance for all classes
  const [attendance, setAttendance] = useState<AttendanceMap>({});
  // All fee records
  const [fees, setFees] = useState<FeeRecord[]>([]);
  // All exams
  const [exams, setExams] = useState<ExamRecord[]>([]);
  // True until the student list arrives
  const [loading, setLoading] = useState(true);
  // Is the edit form open?
  const [editOpen, setEditOpen] = useState(false);
  // Is the reset-password confirmation open?
  const [resetOpen, setResetOpen] = useState(false);
  // True while the password reset is running
  const [resetBusy, setResetBusy] = useState(false);
  // The fee record being paid (null = payment popup closed)
  const [payFee, setPayFee] = useState<FeeRecord | null>(null);
  // False = show only the latest attendance rows; true = show all
  const [showAllAttendance, setShowAllAttendance] = useState(false);

  // Start the live Firestore listeners when the page opens
  useEffect(() => {
      const u1 = subscribeStudents((list) => {
      setStudents(list as Student[]);
      setLoading(false);
    });
    const u2 = subscribeClasses(setClasses);
    const u3 = subscribeAllAttendance(setAttendance);
    const u4 = subscribeFees((list) => setFees(list as FeeRecord[]));
    const u5 = subscribeExams((list) => setExams(list as ExamRecord[]));
    // Cleanup: stop all five listeners when leaving the page
    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
    };
  }, []);

    // The student being shown (undefined until loaded, or if the id is wrong)
    const student = students.find((s) => s.id === id);

  // Text for the Password row: the date it was set, or a note that the student signs in with their NIC
  const passwordStatus = student?.passwordSetAt
    ? `Set on ${new Date(student.passwordSetAt).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })}`
    : 'Not set (signs in with NIC)';

  // Ask the server to reset this student's password (uses the tutor's login token)
  async function handleResetPassword() {
    if (!user) return;
    setResetBusy(true);
    try {
      // Get the tutor's login token to prove who is calling
      const token = await user.getIdToken();
      // Call the admin API route that does the reset
      const res = await fetch('/api/admin/reset-student-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ studentId: id }),
      });
      // Read the reply (an empty object if it isn't valid JSON)
      const data = await res.json().catch(() => ({}));
      // If the server refused, jump to the error message below
      if (!res.ok) throw new Error(data.error || 'Could not reset the password.');
      toast('Password reset. The student can sign in with email + NIC.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not reset the password', 'red');
    // Always stop the busy state and close the popup
    } finally {
      setResetBusy(false);
      setResetOpen(false);
    }
  }

  // Classes this student is enrolled in
  const studentClasses = useMemo(
    () => classes.filter((c) => student?.classIds.includes(c.id)),
    [classes, student]
  );
  // Overall attendance percentage across all their classes (null if there is no data)
  const attRate = student ? studentAttRate(attendance, student.id, student.classIds) : null;

  // Fee records of this student only
  const myFees = useMemo(() => fees.filter((f) => f.studentId === id), [fees, id]);
  // Fee records that are still unpaid
  const unpaidFees = myFees.filter((f) => feeStatus(f) === 'unpaid');
  // Total amount still owed (amount minus paid, added up)
  const owed = unpaidFees.reduce((sum, f) => sum + (f.amount - f.paid), 0);
  // Fee records sorted with the newest month first
  const feeHistory = useMemo(
    () => [...myFees].sort((a, b) => b.month.localeCompare(a.month)),
    [myFees]
  );
  // Lookup table from class id to class name
  const classNameById = useMemo(
    () => Object.fromEntries(classes.map((c) => [c.id, c.name])),
    [classes]
  );

  // Work out the text and colour for the Fees summary card: Free, All paid, or X unpaid
  let feeValue = '—';
  let feeSub = 'No fees yet';
  let feeColor: string | undefined;
  if (student?.billingStatus === 'free') {
    feeValue = 'Free';
    feeSub = 'No fees tracked';
  } else if (myFees.length > 0 && unpaidFees.length === 0) {
    feeValue = 'All paid';
    feeSub = `${myFees.length} fee ${myFees.length === 1 ? 'record' : 'records'}`;
    feeColor = feeStatusColor.paid;
  } else if (unpaidFees.length > 0) {
    feeValue = `${unpaidFees.length} unpaid`;
    feeSub = `LKR ${owed.toLocaleString()} owed`;
    feeColor = feeStatusColor.unpaid;
  }

  // Exams from this student's classes, each with their mark and percentage, newest first
  const examResults = useMemo<ExamResult[]>(() => {
    if (!student) return [];
    return exams
      // Only exams from classes this student is in
      .filter((e) => student.classIds.includes(e.classId))
      .map((e) => {
        // This student's saved mark (may be missing or empty)
        const raw = e.marks?.[student.id];
        let mark: number | null = null;
        // Use the mark only if it is a real number
        if (raw !== undefined && raw !== null && raw !== '') {
          const n = Number(raw);
          if (Number.isFinite(n) && e.maxMarks > 0) mark = n;
        }
        return {
          exam: e,
          mark,
          // Percentage = mark divided by full marks, times 100
          percent: mark === null ? null : (mark / e.maxMarks) * 100,
        };
      })
      // Newest exam first
      .sort((a, b) => b.exam.date.localeCompare(a.exam.date));
  }, [exams, student]);

  // Average exam percentage and how many exams have a mark
  const examStats = useMemo<{ avg: number | null; count: number }>(() => {
    // Percentages of the exams that have a mark
    const percents = examResults.flatMap((r) => (r.percent === null ? [] : [r.percent]));
    if (percents.length === 0) return { avg: null, count: 0 };
    const avg = Math.round(percents.reduce((a, b) => a + b, 0) / percents.length);
    return { avg, count: percents.length };
  }, [examResults]);

  // One row for every past session of each of the student's classes, newest first
  const attendanceHistory = useMemo<AttendanceRow[]>(() => {
    if (!student) return [];
    return studentClasses
      .flatMap((c) =>
        sessionsForClass(attendance, c.id).map((session): AttendanceRow => {
          // This student's status in this session (anything other than present or late counts as absent)
          const statusMap = session.statusMap as Record<string, string>;
          const value = statusMap[student.id];
          return {
            key: `${c.id}__${session.date}`,
            date: session.date,
            className: c.name,
            status: value === 'present' || value === 'late' ? value : 'absent',
          };
        })
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, studentClasses, student]);

  // Sessions attended (present or late)
  const attendedCount = attendanceHistory.filter((r) => r.status !== 'absent').length;
  // Rows to show: all of them, or only the latest few
  const visibleAttendance = showAllAttendance
    ? attendanceHistory
    : attendanceHistory.slice(0, HISTORY_PREVIEW);

  // Everything below is what appears on the screen
  return (
    <div>
      {/* Link back to the Students list */}
      <Link href="/dashboard/students" className="text-sm text-muted">
        ← Back to students
      </Link>

      {/* Loading message, "not found" message, or the full profile */}
      {loading ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : !student ? (
        <p className="mt-4 text-sm text-muted">Student not found.</p>
      ) : (
        <>
          {/* Header: avatar circle with initials, name, school and grade */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent/20 text-lg font-bold text-accent2">
                {initials(student.name)}
              </div>
              <div>
                <h1 className="text-xl font-bold">{student.name}</h1>
                <p className="mt-0.5 text-sm text-muted">
                  {student.school || 'No school added'}
                  {student.grade ? ` · ${student.grade}` : ''}
                </p>
              </div>
            </div>
            {/* Edit button, and Reset password button (asks for confirmation first) */}
            <div className="flex gap-2">
              <button className="btn btn-outline" onClick={() => setEditOpen(true)}>
                Edit
              </button>
              <button
                className="btn btn-outline"
                onClick={() => setResetOpen(true)}
                disabled={resetBusy}
              >
              <i className="ti ti-key" />
                Reset password
              </button>
            </div>
          </div>

          {/* Four summary cards: attendance, classes, fees and exam average */}
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Attendance"
              value={attRate === null ? '—' : `${attRate}%`}
              sub={attRate === null ? 'No sessions recorded yet' : 'Across all classes'}
              color={attColor(attRate)}
            />
            <StatCard
              label="Classes"
              value={String(studentClasses.length)}
              sub="Currently enrolled"
            />
            <StatCard label="Fees" value={feeValue} sub={feeSub} color={feeColor} />
            <StatCard
              label="Exam average"
              value={examStats.avg === null ? '—' : `${examStats.avg}%`}
              sub={
                examStats.avg === null
                  ? 'No marks yet'
                  : `${examStats.count} ${examStats.count === 1 ? 'exam' : 'exams'}`
              }
            />
          </div>

          {/* Details card: contact info, enrol date, fee type, password status and notes */}
          <div className="card mt-5">
            <h2 className="mb-4 text-sm font-semibold">Details</h2>
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Detail label="Email" value={student.email} />
              <Detail label="NIC" value={student.nic} />
              <Detail label="Phone" value={student.phone} />
              <Detail label="Parent phone" value={student.parent} />
              <Detail label="School" value={student.school} />
              <Detail label="Grade" value={student.grade} />
              <Detail label="Enrolled" value={fmtDate(student.enrollDate)} />
              <Detail
                label="Fees"
                value={student.billingStatus === 'free' ? 'Free (no fees tracked)' : 'Normal'}
              />
              <Detail label="Password" value={passwordStatus} />
            </div>

            {/* Notes (only shown if there are any) */}
            {student.notes && (
              <div className="mt-4">
                <div className="text-xs text-muted">Notes</div>
                <div className="mt-0.5 whitespace-pre-wrap text-sm">{student.notes}</div>
              </div>
            )}
          </div>
          
          {/* Classes card: each class with this student's attendance rate */}
          <div className="card mt-5">
            <h2 className="mb-1 text-sm font-semibold">Classes</h2>
            {/* Empty message, or one row per class */}
            {studentClasses.length === 0 ? (
              <p className="text-sm text-muted">Not enrolled in any class.</p>
            ) : (
              <div>
                {/* One row per class: name, schedule and fee, and the attendance rate */}
                {studentClasses.map((c) => {
                  // This student's attendance percentage in this class
                  const rate = attRateFor(attendance, student.id, c.id);
                  return (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 py-3 last:border-none"
                    >
                      <div>
                        <div className="text-sm font-medium">
                          {c.name}
                          {c.archived && <span className="ml-2 text-xs text-muted">(archived)</span>}
                        </div>
                        <div className="mt-0.5 text-xs text-muted">
                          {c.day} · {c.time} · LKR {Number(c.fee || 0).toLocaleString()}/mo
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold" style={{ color: attColor(rate) }}>
                          {rate === null ? '—' : `${rate}%`}
                        </div>
                        <div className="text-xs text-muted">attendance</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Fee history card */}
          <div className="card mt-5">
            <h2 className="mb-3 text-sm font-semibold">Fee history</h2>
            {/* Free students: a message; no records yet: a message; otherwise the fee table */}
            {student.billingStatus === 'free' ? (
              <p className="text-sm text-muted">Fees are not tracked for this student.</p>
            ) : feeHistory.length === 0 ? (
              <p className="text-sm text-muted">No fee records yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-border/60 text-left text-xs uppercase tracking-wide text-muted">
                      <th className="px-2 py-2">Month</th>
                      <th className="px-2 py-2">Class</th>
                      <th className="px-2 py-2">Amount</th>
                      <th className="px-2 py-2">Paid</th>
                      <th className="px-2 py-2">Status</th>
                      <th className="px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* One row per fee record */}
                    {feeHistory.map((f) => {
                      // Status of this fee (paid, partial or unpaid)
                      const status = feeStatus(f);
                      return (
                        <tr key={f.id} className="border-b border-border/60 last:border-none">
                          <td className="px-2 py-2.5 text-sm">{fmtMonth(f.month)}</td>
                          <td className="px-2 py-2.5 text-sm">{classNameById[f.classId] || 'Unknown'}</td>
                          <td className="px-2 py-2.5 text-sm">LKR {f.amount.toLocaleString()}</td>
                          <td className="px-2 py-2.5 text-sm">LKR {f.paid.toLocaleString()}</td>
                          <td className="px-2 py-2.5">
                            <FeeBadge status={status ?? undefined} />
                          </td>
                          <td className="px-2 py-2.5 text-right">
                            {/* Pay button only for unpaid fees */}
                            {status === 'unpaid' && (
                              <button
                                className="btn btn-success text-xs px-2 py-1"
                                onClick={() => setPayFee(f)}
                              > <img src="/general/coin.png" alt="arrow-right" className="h-4 w-4 object-contain" />
                                Pay
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Exam results card */}
          <div className="card mt-5">
            <h2 className="mb-3 text-sm font-semibold">Exam results</h2>
            {/* Empty message, or the exam table */}
            {examResults.length === 0 ? (
              <p className="text-sm text-muted">No exams for this student&apos;s classes yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-border/60 text-left text-xs uppercase tracking-wide text-muted">
                      <th className="px-2 py-2">Date</th>
                      <th className="px-2 py-2">Exam</th>
                      <th className="px-2 py-2">Class</th>
                      <th className="px-2 py-2">Type</th>
                      <th className="px-2 py-2">Mark</th>
                      <th className="px-2 py-2">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* One row per exam */}
                    {examResults.map((r) => {
                      // Name and colour of this exam's type
                      const typeInfo = EXAM_TYPES.find((t) => t.id === r.exam.type);
                      return (
                        <tr key={r.exam.id} className="border-b border-border/60 last:border-none">
                          <td className="px-2 py-2.5 text-sm">{fmtDate(r.exam.date)}</td>
                          <td className="px-2 py-2.5 text-sm">
                            {/* The exam name links to the exam's page */}
                            <Link href={`/dashboard/exams/${r.exam.id}`} className="hover:underline">
                              {r.exam.name}
                            </Link>
                          </td>
                          <td className="px-2 py-2.5 text-sm">
                            {classNameById[r.exam.classId] || 'Unknown'}
                          </td>
                          <td className="px-2 py-2.5">
                            {/* Coloured type badge, or a dash if the type is unknown */}
                            {typeInfo ? (
                              <span
                                className="rounded-full px-2 py-0.5 text-xs"
                                style={{ color: typeInfo.color, backgroundColor: `${typeInfo.color}26` }}
                              >
                                {typeInfo.label}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-sm">
                            {/* Mark out of full marks, or "Not marked" */}
                            {r.mark === null ? (
                              <span className="text-muted">Not marked</span>
                            ) : (
                              `${r.mark} / ${r.exam.maxMarks}`
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-sm font-semibold">
                            {r.percent === null ? '—' : `${Math.round(r.percent)}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Attendance history card */}
          <div className="card mt-5">
            <h2 className="text-sm font-semibold">Attendance history</h2>
            {/* Empty message, or the summary line and the table */}
            {attendanceHistory.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No sessions recorded for this student&apos;s classes yet.</p>
            ) : (
              <>
                {/* Summary: how many sessions the student attended */}
                <p className="mb-3 mt-0.5 text-xs text-muted">
                  Attended {attendedCount} of {attendanceHistory.length} sessions
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b border-border/60 text-left text-xs uppercase tracking-wide text-muted">
                        <th className="px-2 py-2">Date</th>
                        <th className="px-2 py-2">Class</th>
                        <th className="px-2 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* One row per session, with the status in its colour */}
                      {visibleAttendance.map((row) => (
                        <tr key={row.key} className="border-b border-border/60 last:border-none">
                          <td className="px-2 py-2.5 text-sm">{fmtDate(row.date)}</td>
                          <td className="px-2 py-2.5 text-sm">{row.className}</td>
                          <td
                            className="px-2 py-2.5 text-sm font-medium"
                            style={{ color: STATUS_COLOR[row.status] }}
                          >
                            {STATUS_LABEL[row.status]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Show all / Show less button (only when there are more rows than the preview) */}
                {attendanceHistory.length > HISTORY_PREVIEW && (
                  <button
                    className="mt-3 text-xs text-accent2"
                    onClick={() => setShowAllAttendance(!showAllAttendance)}
                  >
                    {showAllAttendance ? 'Show less' : `Show all ${attendanceHistory.length}`}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Fee payment popup */}
          <PaymentModal
            open={payFee !== null}
            onClose={() => setPayFee(null)}
            fee={payFee}
            studentName={student.name}
            className={payFee ? classNameById[payFee.classId] || 'Unknown' : ''}
          />

          {/* Confirm resetting the password */}
          <ConfirmDialog
            open={resetOpen}
            title="Reset password?"
            message={`${student.name}'s password will be removed and they will be signed out everywhere. They can then sign in with their email and NIC and choose a new password.`}
            confirmLabel="Reset"
            busy={resetBusy}
            onCancel={() => setResetOpen(false)}
            onConfirm={handleResetPassword}
          />

          {/* Edit student form popup */}
          <StudentFormModal
            open={editOpen}
            onClose={() => setEditOpen(false)}
            student={student}
            allStudents={students}
            classes={classes}
          />
        </>
      )}
    </div>
  );
}