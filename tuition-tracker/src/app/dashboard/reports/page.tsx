'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/Authentication';
import { useToast } from '@/context/ToastContext';
import { logActivity } from '@/lib/activityLog';
import { localISO } from '@/lib/dateUtils';
import {
  buildReportRows,
  downloadReportCsv,
  loadReportData,
  REPORT_TYPES,
  reportRowsToCsv,
  type AttendanceStatusFilter,
  type FeeStatusFilter,
  type ReportDataset,
  type ReportDocument,
  type ReportFilter,
  type ReportTypeId,
} from '@/lib/reportsApi';

type DatePreset = 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'all' | 'custom';

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'thisYear', label: 'This year' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom' },
];

const TYPE_ICONS: Record<ReportTypeId, string> = {
  students: 'ti-users',
  classes: 'ti-books',
  attendance: 'ti-calendar-check',
  exams: 'ti-school',
  fees: 'ti-cash',
};

const EMPTY_DATA: ReportDataset = {};
const EMPTY_REPORTS: ReportDocument[] = [];
const ALL_TYPES = REPORT_TYPES.map(({ id }) => id);

function getDateRange(preset: DatePreset, customStart: string, customEnd: string) {
  if (preset === 'all') return { startDate: '', endDate: '' };
  if (preset === 'custom') return { startDate: customStart, endDate: customEnd };

  const today = new Date();
  const todayString = localISO(today);
  if (preset === 'today') return { startDate: todayString, endDate: todayString };

  if (preset === 'yesterday') {
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const date = localISO(yesterday);
    return { startDate: date, endDate: date };
  }

  if (preset === 'last7') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { startDate: localISO(start), endDate: todayString };
  }

  if (preset === 'thisMonth') {
    return { startDate: localISO(new Date(today.getFullYear(), today.getMonth(), 1)), endDate: todayString };
  }

  if (preset === 'lastMonth') {
    return {
      startDate: localISO(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      endDate: localISO(new Date(today.getFullYear(), today.getMonth(), 0)),
    };
  }

  return { startDate: localISO(new Date(today.getFullYear(), 0, 1)), endDate: todayString };
}

function formatDate(value: string) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function SegmentedFilter<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <div className="text-xs font-medium text-muted mb-1.5">{label}</div>
      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card2 p-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              value === option.value
                ? 'bg-card text-accent2 shadow-sm'
                : 'text-muted hover:text-foreground'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState<ReportDataset>(EMPTY_DATA);
  const [loadResult, setLoadResult] = useState<{ key: string; error: string | null } | null>(null);
  const [exportError, setExportError] = useState('');
  const [reload, setReload] = useState(0);
  const [preset, setPreset] = useState<DatePreset>('thisMonth');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<ReportTypeId[]>(ALL_TYPES);
  const [feeStatus, setFeeStatus] = useState<FeeStatusFilter>('all');
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatusFilter>('all');
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [classIds, setClassIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [classSearch, setClassSearch] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user?.uid) return;
    const key = `${user.uid}:${reload}`;
    loadReportData()
      .then((loaded) => {
        if (active) {
          setData(loaded);
          setLoadResult({ key, error: null });
        }
      })
      .catch(() => {
        if (active) setLoadResult({ key, error: 'Could not load report data. Check your connection and try again.' });
      });

    return () => {
      active = false;
    };
  }, [user?.uid, reload]);

  const dateRange = useMemo(
    () => getDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );
  const requestKey = user?.uid ? `${user.uid}:${reload}` : '';
  const requestReady = Boolean(user?.uid) && loadResult?.key === requestKey;
  const requestSucceeded = requestReady && loadResult?.error === null;
  const filter = useMemo<ReportFilter>(
    () => ({
      ...dateRange,
      feeStatus,
      attendanceStatus,
      studentIds,
      classIds,
    }),
    [dateRange, feeStatus, attendanceStatus, studentIds, classIds]
  );
  const allRows = useMemo(
    () => (requestSucceeded ? buildReportRows(data, ALL_TYPES, filter) : []),
    [data, filter, requestSucceeded]
  );
  const selectedLabels = useMemo(
    () => new Set(REPORT_TYPES.filter(({ id }) => selectedTypes.includes(id)).map(({ label }) => label)),
    [selectedTypes]
  );
  const rows = useMemo(
    () => allRows.filter((row) => selectedLabels.has(row.type)),
    [allRows, selectedLabels]
  );

  const students = data.students ?? EMPTY_REPORTS;
  const classes = data.classes ?? EMPTY_REPORTS;
  const matchingStudents = useMemo(() => {
    const query = studentSearch.trim().toLowerCase();
    return students
      .filter((student) => {
        if (!query) return true;
        return `${student.name || ''} ${student.nic || ''}`.toLowerCase().includes(query);
      })
      .slice(0, 12);
  }, [students, studentSearch]);
  const matchingClasses = useMemo(() => {
    const query = classSearch.trim().toLowerCase();
    return classes.filter((classDoc) => String(classDoc.name || '').toLowerCase().includes(query));
  }, [classes, classSearch]);
  const selectedStudents = students.filter((student) => studentIds.includes(student.id));

  const attendanceRows = rows.filter((row) => row.type === 'Attendance');
  const attendancePresent = attendanceRows.filter((row) => row.status === 'Present' || row.status === 'Late').length;
  const attendanceRate = attendanceRows.length
    ? Math.round((attendancePresent / attendanceRows.length) * 100)
    : null;
  const examRows = rows.filter(
    (row) =>
      row.type === 'Exam marks' &&
      row.score !== '' &&
      Number.isFinite(Number(row.score)) &&
      Number.isFinite(Number(row.maxScore)) &&
      Number(row.maxScore) > 0
  );
  const examAverage = examRows.length
    ? Math.round(
        examRows.reduce((total, row) => total + (Number(row.score) / Number(row.maxScore)) * 100, 0) /
          examRows.length
      )
    : null;
  const feeRows = rows.filter((row) => row.type === 'Fees');
  const feesExpected = feeRows.reduce((total, row) => total + Number(row.amount || 0), 0);
  const feesCollected = feeRows.reduce((total, row) => total + Number(row.paid || 0), 0);
  const rowsByType = new Map(
    REPORT_TYPES.map((type) => [type.id, allRows.filter((row) => row.type === type.label).length])
  );

  const customRangeInvalid =
    preset === 'custom' && (!customStart || !customEnd || customStart > customEnd);
  const isLoading = Boolean(user?.uid) && !requestReady;
  const visibleLoadError = !user?.uid
    ? 'Please sign in again to load reports.'
    : requestReady
      ? loadResult?.error || ''
      : '';
  const activeFilterCount =
    studentIds.length +
    classIds.length +
    Number(selectedTypes.includes('fees') && feeStatus !== 'all') +
    Number(selectedTypes.includes('attendance') && attendanceStatus !== 'all');
  const rangeLabel =
    preset === 'custom'
      ? `${customStart ? formatDate(customStart) : 'Start date'} – ${customEnd ? formatDate(customEnd) : 'End date'}`
      : DATE_PRESETS.find((item) => item.id === preset)?.label || 'This month';
  const typeSelectionLabel =
    selectedTypes.length === 0
      ? 'Select report types'
      : selectedTypes.length === REPORT_TYPES.length
        ? 'All report types'
        : `${selectedTypes.length} selected`;

  function toggleType(id: ReportTypeId) {
    setSelectedTypes((previous) =>
      previous.includes(id) ? previous.filter((type) => type !== id) : [...previous, id]
    );
    setExportError('');
  }

  function clearAdvancedFilters() {
    setStudentIds([]);
    setClassIds([]);
    setStudentSearch('');
    setClassSearch('');
    setFeeStatus('all');
    setAttendanceStatus('all');
    setExportError('');
  }

  function toggleStudent(id: string) {
    setStudentIds((previous) =>
      previous.length === 0 ? [id] : previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]
    );
    setExportError('');
  }

  function toggleClass(id: string) {
    setClassIds((previous) =>
      previous.length === 0 ? [id] : previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]
    );
    setExportError('');
  }

  function exportReport() {
    setExportError('');
    if (customRangeInvalid) {
      setExportError('Choose a valid start and end date.');
      return;
    }
    if (!rows.length) {
      setExportError('No records match these report types and filters.');
      return;
    }

    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const range = dateRange.startDate && dateRange.endDate
        ? `${dateRange.startDate}-to-${dateRange.endDate}`
        : 'all-time';
      downloadReportCsv(reportRowsToCsv(rows), `tuition-tracker-report-${range}-${stamp}.csv`);
      void logActivity('data.export', {
        entityType: 'data',
        summary: `Exported CSV report (${selectedTypes.join(', ')}, ${rows.length} records)`,
      });
      toast(`Report downloaded — ${rows.length} records`);
    } catch {
      setExportError('Could not create the report download. Please try again.');
    }
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <div>
          <div className="flex items-center gap-2 text-accent2 mb-1">
            <i className="ti ti-chart-bar text-lg" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-wider">Insights</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground">Reports</h1>
          <p className="text-sm text-muted mt-1">Choose a period and build a report from your tutoring data.</p>
        </div>
      </div>

      {visibleLoadError ? (
        <div className="card flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-red" role="alert">{visibleLoadError}</p>
          {user?.uid && (
            <button type="button" className="btn btn-outline" onClick={() => setReload((value) => value + 1)}>
              Try again
            </button>
          )}
        </div>
      ) : (
        <>
          <section className="card mb-4" aria-label="Report filters">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto_auto] lg:items-end">
              <div className="min-w-0">
                <span className="mb-1.5 block text-xs font-medium text-muted">Date range</span>
                <details className="group relative">
                  <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-border bg-card2 px-3 py-2 text-sm text-foreground [&::-webkit-details-marker]:hidden">
                    <span className="flex min-w-0 items-center gap-2">
                      <i className="ti ti-calendar text-accent2" aria-hidden="true" />
                      <span className="truncate">{rangeLabel}</span>
                    </span>
                    <i className="ti ti-chevron-down shrink-0 text-muted" aria-hidden="true" />
                  </summary>
                  <div className="absolute left-0 right-0 z-30 mt-2 max-h-[min(70vh,28rem)] overflow-y-auto rounded-xl border border-border bg-card p-2 shadow-xl sm:right-auto sm:min-w-[17rem]">
                    <div className="grid gap-1">
                      {DATE_PRESETS.map(({ id, label }) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={preset === id}
                          onClick={(event) => {
                            setPreset(id);
                            setExportError('');
                            if (id !== 'custom') event.currentTarget.closest('details')?.removeAttribute('open');
                          }}
                          className={`flex min-h-10 w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                            preset === id ? 'bg-accent2/10 font-medium text-accent2' : 'text-foreground hover:bg-card2'
                          }`}
                        >
                          {label}
                          {preset === id && <i className="ti ti-check" aria-hidden="true" />}
                        </button>
                      ))}
                    </div>
                    {preset === 'custom' && (
                      <div className="mt-2 grid gap-2 border-t border-border pt-3">
                        <label>
                          <span className="mb-1 block text-xs text-muted">Start date</span>
                          <input
                            type="date"
                            className="w-full rounded-lg border border-border bg-card2 px-3 py-2 text-sm text-foreground"
                            value={customStart}
                            onChange={(event) => {
                              setCustomStart(event.target.value);
                              setExportError('');
                            }}
                          />
                        </label>
                        <label>
                          <span className="mb-1 block text-xs text-muted">End date</span>
                          <input
                            type="date"
                            className="w-full rounded-lg border border-border bg-card2 px-3 py-2 text-sm text-foreground"
                            value={customEnd}
                            onChange={(event) => {
                              setCustomEnd(event.target.value);
                              setExportError('');
                            }}
                          />
                        </label>
                        {customRangeInvalid && (
                          <p className="text-xs text-amber" role="status">
                            Choose valid start and end dates.
                          </p>
                        )}
                      </div>
                    )}
                    <p className="px-2 pt-2 text-[11px] leading-4 text-muted">
                      Dates use enrollment, class sessions, exam dates, and fee billing months.
                    </p>
                  </div>
                </details>
              </div>

              <div className="min-w-0">
                <span className="mb-1.5 block text-xs font-medium text-muted">Include data</span>
                <details className="group relative">
                  <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-border bg-card2 px-3 py-2 text-sm text-foreground [&::-webkit-details-marker]:hidden">
                    <span className="flex min-w-0 items-center gap-2">
                      <i className="ti ti-files text-accent2" aria-hidden="true" />
                      <span className="truncate">{typeSelectionLabel}</span>
                    </span>
                    <i className="ti ti-chevron-down shrink-0 text-muted" aria-hidden="true" />
                  </summary>
                  <div className="absolute left-0 right-0 z-30 mt-2 max-h-[min(70vh,28rem)] overflow-y-auto rounded-xl border border-border bg-card p-2 shadow-xl sm:right-auto sm:min-w-[18rem]">
                    <div className="flex items-center justify-between gap-3 border-b border-border px-2 pb-2">
                      <span className="text-xs font-medium text-muted">Select one or more</span>
                      <div className="flex items-center gap-3">
                        {selectedTypes.length > 0 && (
                          <button
                            type="button"
                            className="text-xs font-medium text-accent2 hover:underline"
                            onClick={() => setSelectedTypes([])}
                          >
                            Clear
                          </button>
                        )}
                        {selectedTypes.length < REPORT_TYPES.length && (
                          <button
                            type="button"
                            className="text-xs font-medium text-accent2 hover:underline"
                            onClick={() => setSelectedTypes([...ALL_TYPES])}
                          >
                            Select all
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid gap-1 pt-2">
                      {REPORT_TYPES.map((type) => {
                        const active = selectedTypes.includes(type.id);
                        return (
                          <label
                            key={type.id}
                            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-card2"
                          >
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() => toggleType(type.id)}
                              className="h-4 w-4 shrink-0 accent-accent2"
                            />
                            <i className={`ti ${TYPE_ICONS[type.id]} text-muted`} aria-hidden="true" />
                            <span className="min-w-0 flex-1 text-sm text-foreground">{type.label}</span>
                            <span className="rounded-full bg-card2 px-2 py-0.5 text-xs text-muted">
                              {rowsByType.get(type.id) || 0}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </details>
              </div>

              <div className="min-w-0">
                <span className="mb-1.5 block text-xs font-medium text-muted">Filters</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((value) => !value)}
                    className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-card2 px-3 py-2 text-sm font-medium text-foreground hover:bg-card"
                    aria-expanded={advancedOpen}
                  >
                    <i className="ti ti-adjustments-horizontal text-accent2" aria-hidden="true" />
                    <span>Filter</span>
                    {activeFilterCount > 0 && (
                      <span className="rounded-full bg-accent2/10 px-1.5 py-0.5 text-[11px] text-accent2">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={clearAdvancedFilters}
                      className="min-h-11 shrink-0 rounded-lg border border-border px-3 text-xs font-medium text-muted hover:bg-card2 hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted hover:bg-card2 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 lg:w-auto"
                onClick={() => setReload((value) => value + 1)}
                disabled={isLoading}
              >
                <i className={`ti ${isLoading ? 'ti-loader-2 animate-spin' : 'ti-refresh'}`} aria-hidden="true" />
                <span>Refresh</span>
              </button>

              <button
                type="button"
                className="btn btn-primary min-h-11 w-full whitespace-nowrap lg:w-auto"
                onClick={exportReport}
                disabled={isLoading || !rows.length || !selectedTypes.length || customRangeInvalid}
              >
                <i className="ti ti-download mr-1.5" aria-hidden="true" />
                Export{rows.length ? ` ${rows.length.toLocaleString()}` : ''}
              </button>
            </div>

            {advancedOpen && (
              <div className="mt-4 border-t border-border pt-4">
                {(selectedTypes.includes('fees') || selectedTypes.includes('attendance')) && (
                  <div className="mb-5 flex flex-wrap gap-x-8 gap-y-4">
                    {selectedTypes.includes('fees') && (
                      <SegmentedFilter
                        label="Payment status"
                        value={feeStatus}
                        options={[
                          { value: 'all', label: 'All' },
                          { value: 'paid', label: 'Paid' },
                          { value: 'unpaid', label: 'Unpaid' },
                        ]}
                        onChange={setFeeStatus}
                      />
                    )}
                    {selectedTypes.includes('attendance') && (
                      <SegmentedFilter
                        label="Attendance status"
                        value={attendanceStatus}
                        options={[
                          { value: 'all', label: 'All' },
                          { value: 'present', label: 'Present' },
                          { value: 'absent', label: 'Absent' },
                        ]}
                        onChange={setAttendanceStatus}
                      />
                    )}
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div>
                        <h3 className="text-xs font-semibold text-foreground">Students</h3>
                        <p className="text-xs text-muted mt-0.5">
                          {studentIds.length ? `${studentIds.length} selected` : 'All students'}
                        </p>
                      </div>
                      {studentIds.length > 0 && (
                        <button type="button" className="text-xs text-accent2 hover:underline" onClick={() => setStudentIds([])}>
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="relative mb-2">
                      <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm" aria-hidden="true" />
                      <input
                        type="search"
                        value={studentSearch}
                        onChange={(event) => setStudentSearch(event.target.value)}
                        placeholder="Search by student name or NIC"
                        className="w-full rounded-lg border border-border bg-card2 py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted focus:border-accent2 focus:outline-none"
                      />
                    </div>
                    {studentIds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {selectedStudents.map((student) => (
                          <button
                            key={student.id}
                            type="button"
                            onClick={() => toggleStudent(student.id)}
                            className="rounded-full bg-accent2/10 px-2.5 py-1 text-[11px] text-accent2 hover:bg-accent2/15"
                            title="Remove student filter"
                          >
                            {displayStudent(student.name)} <span aria-hidden="true">×</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="max-h-52 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                      {matchingStudents.length ? (
                        matchingStudents.map((student) => {
                          const active = studentIds.includes(student.id);
                          return (
                            <button
                              key={student.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleStudent(student.id)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-card2"
                            >
                              <span className={`w-4 h-4 rounded border flex items-center justify-center ${
                                active ? 'border-accent2 bg-accent2 text-white' : 'border-border text-transparent'
                              }`}>
                                <i className="ti ti-check text-[10px]" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-medium text-foreground truncate">
                                  {displayStudent(student.name) || 'Unnamed student'}
                                </span>
                                <span className="block text-[11px] text-muted truncate">{displayStudent(student.nic) || 'No NIC on file'}</span>
                              </span>
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-3 py-4 text-xs text-muted text-center">No matching students.</div>
                      )}
                    </div>
                    {students.length > 12 && !studentSearch && (
                      <p className="text-[11px] text-muted mt-1.5">Showing 12 students. Search by name or NIC to find others.</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div>
                        <h3 className="text-xs font-semibold text-foreground">Classes</h3>
                        <p className="text-xs text-muted mt-0.5">
                          {classIds.length ? `${classIds.length} selected` : 'All classes'}
                        </p>
                      </div>
                      {classIds.length > 0 && (
                        <button type="button" className="text-xs text-accent2 hover:underline" onClick={() => setClassIds([])}>
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="relative mb-2">
                      <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm" aria-hidden="true" />
                      <input
                        type="search"
                        value={classSearch}
                        onChange={(event) => setClassSearch(event.target.value)}
                        placeholder="Search classes"
                        className="w-full rounded-lg border border-border bg-card2 py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted focus:border-accent2 focus:outline-none"
                      />
                    </div>
                    <div className="max-h-64 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                      {matchingClasses.length ? (
                        matchingClasses.map((classDoc) => {
                          const active = classIds.includes(classDoc.id);
                          return (
                            <button
                              key={classDoc.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleClass(classDoc.id)}
                              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-card2"
                            >
                              <span className={`w-4 h-4 rounded border flex items-center justify-center ${
                                active ? 'border-accent2 bg-accent2 text-white' : 'border-border text-transparent'
                              }`}>
                                <i className="ti ti-check text-[10px]" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-medium text-foreground truncate">
                                  {displayStudent(classDoc.name) || 'Unnamed class'}
                                </span>
                                <span className="block text-[11px] text-muted truncate">
                                  {[classDoc.day, classDoc.time].filter(Boolean).join(' · ') || 'No schedule on file'}
                                </span>
                              </span>
                              {classDoc.archived && <span className="text-[10px] text-muted">Archived</span>}
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-3 py-4 text-xs text-muted text-center">No matching classes.</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mb-4" aria-label="Report summary">
            <SummaryCard icon="ti-files" label="Matching records" value={rows.length.toLocaleString()} />
            <SummaryCard
              icon="ti-calendar-check"
              label="Attendance"
              value={attendanceRate === null ? '—' : `${attendanceRate}% present`}
              detail={`${attendancePresent} present of ${attendanceRows.length}`}
            />
            <SummaryCard
              icon="ti-school"
              label="Exam average"
              value={examAverage === null ? '—' : `${examAverage}%`}
              detail={`${examRows.length} marked scores`}
            />
            <SummaryCard
              icon="ti-cash"
              label="Fees collected"
              value={`LKR ${feesCollected.toLocaleString()}`}
              detail={`LKR ${(feesExpected - feesCollected).toLocaleString()} outstanding`}
            />
          </section>

          {exportError && <p className="text-sm text-red mb-3" role="alert">{exportError}</p>}

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Preview</h2>
                <p className="text-xs text-muted mt-0.5">{rangeLabel} · {rows.length.toLocaleString()} records</p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={exportReport}
                disabled={isLoading || !rows.length || !selectedTypes.length || customRangeInvalid}
              >
                <i className="ti ti-download mr-1.5" aria-hidden="true" />
                Export CSV
              </button>
            </div>

            {isLoading ? (
              <div className="py-8 text-center text-sm text-muted">Loading report data…</div>
            ) : !selectedTypes.length ? (
              <div className="py-8 text-center text-sm text-muted">Choose at least one report type above.</div>
            ) : !rows.length ? (
              <div className="py-8 text-center text-sm text-muted">No records match these dates and filters.</div>
            ) : (
              <div className="overflow-x-auto border border-border rounded-lg">
                <table className="w-full min-w-[900px] text-sm">
                  <thead className="bg-card2 text-left text-xs text-muted">
                    <tr>
                      {['Date', 'Type', 'Student', 'Class', 'Record', 'Score', 'Amount', 'Paid', 'Balance', 'Status'].map((heading) => (
                        <th key={heading} className="px-3 py-2.5 font-medium">{heading}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 12).map((row, index) => (
                      <tr key={`${row.type}-${row.record}-${index}`} className="border-t border-border/70 hover:bg-card2/60">
                        <td className="px-3 py-2.5 whitespace-nowrap text-muted">{row.date || '—'}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{row.type}</td>
                        <td className="px-3 py-2.5">{row.student || '—'}</td>
                        <td className="px-3 py-2.5">{row.className || '—'}</td>
                        <td className="px-3 py-2.5">{row.record}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{row.score ? `${row.score}/${row.maxScore}` : '—'}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{row.amount || '—'}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{row.paid || '—'}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{row.balance || '—'}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{row.status || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 12 && (
                  <div className="px-3 py-2 text-xs text-muted border-t border-border">
                    Showing 12 of {rows.length.toLocaleString()} records. The CSV export includes them all.
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function displayStudent(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

function SummaryCard({
  icon,
  label,
  value,
  detail,
}: {
  icon: string;
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="card">
      <div className="flex items-center gap-2 text-sm text-muted">
        <i className={`ti ${icon} text-accent2`} aria-hidden="true" />
        {label}
      </div>
      <div className="text-xl font-bold text-foreground mt-2">{value}</div>
      {detail && <div className="text-xs text-muted mt-1">{detail}</div>}
    </div>
  );
}
