import { collection, getDocs, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { localISO } from '@/lib/dateUtils';

export const REPORT_TYPES = [
  { id: 'students', label: 'Students', description: 'Enrolment and student details' },
  { id: 'classes', label: 'Classes', description: 'Class and schedule details' },
  { id: 'attendance', label: 'Attendance', description: 'Student attendance by session' },
  { id: 'exams', label: 'Exam marks', description: 'Scores by student and exam' },
  { id: 'fees', label: 'Fees', description: 'Amounts due, collected, and outstanding' },
] as const;

const COLLECTION_IDS = ['students', 'classes', 'attendance', 'exams', 'fees'] as const;

export type ReportTypeId = (typeof REPORT_TYPES)[number]['id'];
export type FeeStatusFilter = 'all' | 'paid' | 'unpaid';
export type AttendanceStatusFilter = 'all' | 'present' | 'absent';

export interface ReportFilter {
  startDate: string;
  endDate: string;
  feeStatus: FeeStatusFilter;
  attendanceStatus: AttendanceStatusFilter;
  studentIds: string[];
  classIds: string[];
}

export interface ReportDocument {
  id: string;
  [key: string]: unknown;
}

export type ReportDataset = Partial<Record<ReportTypeId, ReportDocument[]>>;

export interface ReportRow {
  type: string;
  date: string;
  student: string;
  className: string;
  record: string;
  details: string;
  score: string;
  maxScore: string;
  amount: string;
  paid: string;
  balance: string;
  status: string;
}

const typeLabels = Object.fromEntries(REPORT_TYPES.map(({ id, label }) => [id, label])) as Record<
  ReportTypeId,
  string
>;

export async function loadReportData(): Promise<ReportDataset> {
  const loaded = await Promise.all(
    COLLECTION_IDS.map(async (id) => {
      const snap = await getDocs(collection(db, id));
      return [id, snap.docs.map((entry) => ({ ...entry.data(), id: entry.id }))] as const;
    })
  );
  return Object.fromEntries(loaded) as ReportDataset;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function display(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function dateString(value: unknown): string {
  if (value instanceof Timestamp) return localISO(value.toDate());
  if (value instanceof Date) return localISO(value);
  if (typeof value === 'number' && Number.isFinite(value)) return localISO(new Date(value));
  if (typeof value !== 'string') return '';
  return value.match(/^(\d{4}-\d{2}(?:-\d{2})?)/)?.[1] || '';
}

function includesDate(date: string, filter: ReportFilter): boolean {
  if (!filter.startDate && !filter.endDate) return true;
  if (!date) return false;
  return (!filter.startDate || date >= filter.startDate) && (!filter.endDate || date <= filter.endDate);
}

function monthOverlapsRange(month: string, filter: ReportFilter): boolean {
  if (!filter.startDate && !filter.endDate) return true;
  const match = month.match(/^(\d{4})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const firstDay = `${month}-01`;
  const lastDay = localISO(new Date(year, monthNumber, 0));
  return (!filter.startDate || lastDay >= filter.startDate) && (!filter.endDate || firstDay <= filter.endDate);
}

function serializable(value: unknown): unknown {
  if (value instanceof Timestamp) return localISO(value.toDate());
  if (value instanceof Date) return localISO(value);
  if (Array.isArray(value)) return value.map(serializable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, serializable(item)])
    );
  }
  return value;
}

function makeRow(
  type: ReportTypeId,
  values: Partial<ReportRow> & { record: string; details?: unknown }
): ReportRow {
  return {
    type: typeLabels[type],
    date: values.date || '',
    student: values.student || '',
    className: values.className || '',
    record: values.record,
    details: JSON.stringify(serializable(values.details ?? {})),
    score: values.score || '',
    maxScore: values.maxScore || '',
    amount: values.amount || '',
    paid: values.paid || '',
    balance: values.balance || '',
    status: values.status || '',
  };
}

function amount(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function studentMatches(student: ReportDocument, filter: ReportFilter): boolean {
  if (filter.studentIds.length && !filter.studentIds.includes(student.id)) return false;
  return (
    !filter.classIds.length ||
    stringArray(student.classIds).some((classId) => filter.classIds.includes(classId))
  );
}

function matchesClass(classId: string, filter: ReportFilter): boolean {
  return !filter.classIds.length || filter.classIds.includes(classId);
}

function matchesStudent(studentId: string, filter: ReportFilter): boolean {
  return !filter.studentIds.length || filter.studentIds.includes(studentId);
}

export function buildReportRows(
  data: ReportDataset,
  selectedTypes: readonly ReportTypeId[],
  filter: ReportFilter
): ReportRow[] {
  const selected = new Set(selectedTypes);
  const rows: ReportRow[] = [];
  const students = data.students || [];
  const classes = data.classes || [];
  const studentsById = new Map(students.map((student) => [student.id, student]));
  const classesById = new Map(classes.map((classDoc) => [classDoc.id, classDoc]));
  const studentName = (id: string) => display(studentsById.get(id)?.name) || id || 'Unknown';
  const className = (id: string) => display(classesById.get(id)?.name) || id || 'Unknown';

  if (selected.has('students')) {
    students.forEach((student) => {
      const date = dateString(student.enrollDate);
      if (!includesDate(date, filter) || !studentMatches(student, filter)) return;
      const classIds = stringArray(student.classIds);
      rows.push(
        makeRow('students', {
          date,
          student: display(student.name),
          className: classIds.map(className).join(', '),
          record: 'Student profile',
          details: {
            studentId: student.id,
            email: student.email,
            nic: student.nic,
            phone: student.phone,
            parent: student.parent,
            school: student.school,
            grade: student.grade,
            enrollDate: student.enrollDate,
            billingStatus: student.billingStatus,
            notes: student.notes,
          },
          status: display(student.billingStatus),
        })
      );
    });
  }

  if (selected.has('classes')) {
    classes.forEach((classDoc) => {
      if (!matchesClass(classDoc.id, filter)) return;
      if (
        filter.studentIds.length &&
        !filter.studentIds.some((id) => stringArray(studentsById.get(id)?.classIds).includes(classDoc.id))
      ) {
        return;
      }
      rows.push(
        makeRow('classes', {
          className: display(classDoc.name),
          record: 'Class details',
          details: {
            classId: classDoc.id,
            day: classDoc.day,
            time: classDoc.time,
            duration: classDoc.duration,
            venue: classDoc.venue,
            maxStudents: classDoc.max,
          },
          amount: display(classDoc.fee),
          status: classDoc.archived ? 'Archived' : 'Active',
        })
      );
    });
  }

  if (selected.has('attendance')) {
    (data.attendance || []).forEach((session) => {
      const separator = session.id.lastIndexOf('__');
      if (separator < 1) return;
      const classId = session.id.slice(0, separator);
      const date = session.id.slice(separator + 2);
      if (!matchesClass(classId, filter) || !includesDate(date, filter)) return;

      const statusMap = object(session);
      const enrolled = students.filter((student) => {
        const enrolledOn = dateString(student.enrollDate);
        return (
          stringArray(student.classIds).includes(classId) &&
          (!enrolledOn || enrolledOn <= date) &&
          matchesStudent(student.id, filter)
        );
      });
      const savedStudentIds = Object.keys(statusMap).filter((key) => key !== 'id');
      const studentIds = new Set([
        ...enrolled.map((student) => student.id),
        ...savedStudentIds.filter((id) => matchesStudent(id, filter)),
      ]);

      studentIds.forEach((id) => {
        const rawStatus = statusMap[id];
        const isPresent = rawStatus === 'present' || rawStatus === 'late';
        const status = rawStatus === 'late' ? 'Late' : isPresent ? 'Present' : 'Absent';
        if (filter.attendanceStatus === 'present' && !isPresent) return;
        if (filter.attendanceStatus === 'absent' && isPresent) return;
        rows.push(
          makeRow('attendance', {
            date,
            student: studentName(id),
            className: className(classId),
            record: 'Attendance',
            details: { studentId: id },
            status,
          })
        );
      });
    });
  }

  if (selected.has('exams')) {
    (data.exams || []).forEach((exam) => {
      const date = dateString(exam.date);
      const classId = display(exam.classId);
      if (!includesDate(date, filter) || !matchesClass(classId, filter)) return;
      const marks = object(exam.marks);
      const enrolled = students.filter((student) => {
        const enrolledOn = dateString(student.enrollDate);
        return (
          stringArray(student.classIds).includes(classId) &&
          (!enrolledOn || enrolledOn <= date) &&
          matchesStudent(student.id, filter)
        );
      });
      const studentIds = new Set([
        ...enrolled.map((student) => student.id),
        ...Object.keys(marks).filter((id) => matchesStudent(id, filter)),
      ]);
      const maxMarks = amount(exam.maxMarks);
      studentIds.forEach((id) => {
        const rawMark = marks[id];
        const mark = rawMark === undefined || rawMark === null || rawMark === '' ? '' : display(rawMark);
        const numericMark = amount(rawMark);
        rows.push(
          makeRow('exams', {
            date,
            student: studentName(id),
            className: className(classId),
            record: display(exam.name) || 'Exam',
            details: {
              examId: exam.id,
              type: exam.type,
              mark,
              maxMarks,
              percentage: mark && maxMarks ? Math.round((numericMark / maxMarks) * 100) : '',
            },
            score: mark,
            maxScore: display(maxMarks),
            status: mark ? 'Marked' : 'Not marked',
          })
        );
      });
    });
  }

  if (selected.has('fees')) {
    (data.fees || []).forEach((fee) => {
      const month = dateString(fee.month);
      const studentId = display(fee.studentId);
      const classId = display(fee.classId);
      if (
        !monthOverlapsRange(month, filter) ||
        !matchesClass(classId, filter) ||
        !matchesStudent(studentId, filter)
      ) {
        return;
      }

      const expected = amount(fee.amount);
      const paid = amount(fee.paid);
      const status = paid >= expected ? 'Paid' : 'Unpaid';
      if (filter.feeStatus !== 'all' && status.toLowerCase() !== filter.feeStatus) return;
      rows.push(
        makeRow('fees', {
          date: month,
          student: studentName(studentId),
          className: className(classId),
          record: 'Fee record',
          details: { feeId: fee.id, method: fee.method, paidDate: fee.paidDate, note: fee.note },
          amount: display(expected),
          paid: display(paid),
          balance: display(expected - paid),
          status,
        })
      );
    });
  }

  return rows.sort((a, b) => {
    if (!a.date) return b.date ? 1 : a.type.localeCompare(b.type);
    if (!b.date) return -1;
    return b.date.localeCompare(a.date) || a.type.localeCompare(b.type);
  });
}

export function reportRowsToCsv(rows: ReportRow[]): string {
  const headers: { key: keyof ReportRow; label: string }[] = [
    { key: 'type', label: 'Report type' },
    { key: 'date', label: 'Date' },
    { key: 'student', label: 'Student' },
    { key: 'className', label: 'Class' },
    { key: 'record', label: 'Record' },
    { key: 'details', label: 'Details' },
    { key: 'score', label: 'Score' },
    { key: 'maxScore', label: 'Max score' },
    { key: 'amount', label: 'Amount' },
    { key: 'paid', label: 'Paid' },
    { key: 'balance', label: 'Balance' },
    { key: 'status', label: 'Status' },
  ];
  const escape = (value: string) => {
    const safeValue = /^[\t\r ]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safeValue.replace(/"/g, '""')}"`;
  };
  return [
    headers.map(({ label }) => escape(label)).join(','),
    ...rows.map((row) => headers.map(({ key }) => escape(row[key])).join(',')),
  ].join('\r\n');
}

export function downloadReportCsv(csv: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
