'use client';

import { useEffect, useMemo, useState } from 'react';
import Modal from '@/components/Modal';
import FeeBadge from '@/components/FeeBadge';
import Pagination from '@/components/Pagination';
import { fmtMonth, MONTHS } from '@/lib/dateUtils';
import type { ClassRef, FeeRecord } from '@/types';

const ALL = 'all';
const PAGE_SIZE = 10;
const sel =
  'px-2.5 py-1.5 bg-card2 border border-border rounded-lg text-sm text-foreground max-w-full';

const feeStatus = (fee?: FeeRecord | null): 'paid' | 'unpaid' | undefined => {
  if (!fee) return undefined;
  return Number(fee.paid) >= Number(fee.amount) ? 'paid' : 'unpaid';
};

/**
 * fees: this student's fee rows (already limited to the class chosen at the
 * top of the page). Shows the latest five, with a month filter; "See all"
 * opens the full table.
 */
interface FeesSectionProps {
  fees: FeeRecord[];
  classes: ClassRef[];
  /** 'all' or a class id. */
  classFilter: string;
}

export default function FeesSection({ fees, classes, classFilter }: FeesSectionProps) {
  const [month, setMonth] = useState<string>(ALL); // 'all' | 'YYYY-MM'
  const [allOpen, setAllOpen] = useState(false);

  const className = (id: string) => classes.find((c) => c.id === id)?.name || 'Unknown';

  const months = useMemo(() => [...new Set(fees.map((f) => f.month))].sort().reverse(), [fees]);
  useEffect(() => {
    if (month !== ALL && !months.includes(month)) setMonth(ALL);
  }, [months, month]);

  const filtered = useMemo(() => (month === ALL ? fees : fees.filter((f) => f.month === month)), [fees, month]);
  const lastFive = filtered.slice(0, 5); // fees arrive newest-first

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
        <div className="text-[15px] font-semibold text-foreground flex items-center gap-2">
          <i className="ti ti-receipt-2 text-accent2 text-lg" /> Fee records
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {months.length > 1 && (
            <select className={sel} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Filter by month">
              <option value={ALL}>All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {fmtMonth(m)}
                </option>
              ))}
            </select>
          )}
          {filtered.length > 5 && (
            <button className="btn btn-outline text-xs px-2.5 py-1.5" onClick={() => setAllOpen(true)}>
              See all ({filtered.length})
            </button>
          )}
        </div>
      </div>

      {lastFive.length === 0 ? (
        <div className="text-center text-muted py-7 text-sm">No fee records yet.</div>
      ) : (
        <div className="flex flex-col gap-2">
          {lastFive.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between gap-3 bg-card2 border border-border rounded-lg px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground">{fmtMonth(f.month)}</div>
                <div className="text-[13px] text-muted truncate">
                  {className(f.classId)}
                  {f.paidDate ? ` · paid ${f.paidDate}` : ''}
                  {f.method ? ` · ${f.method}` : ''}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm">
                  <span className={f.paid > 0 ? 'text-green font-semibold' : 'text-muted'}>
                    {Number(f.paid).toLocaleString()}
                  </span>
                  <span className="text-muted"> / {Number(f.amount).toLocaleString()}</span>
                </div>
                <div className="mt-0.5">
                  <FeeBadge status={feeStatus(f) ?? undefined} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <AllFeesModal
        open={allOpen}
        onClose={() => setAllOpen(false)}
        fees={fees}
        classes={classes}
        initialClass={classFilter}
        initialMonth={month}
      />
    </div>
  );
}

/* ─────────── full table (same columns as the admin Fees table) ─────────── */

interface AllFeesModalProps {
  open: boolean;
  onClose: () => void;
  fees: FeeRecord[];
  classes: ClassRef[];
  initialClass: string;
  initialMonth: string;
}

function AllFeesModal({ open, onClose, fees, classes, initialClass, initialMonth }: AllFeesModalProps) {
  const [year, setYear] = useState<string>(ALL);
  const [month, setMonth] = useState<string>(ALL); // '01'..'12'
  const [status, setStatus] = useState<string>(ALL);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (open) {
      setYear(initialMonth !== ALL ? initialMonth.slice(0, 4) : ALL);
      setMonth(initialMonth !== ALL ? initialMonth.slice(5, 7) : ALL);
      setStatus(ALL);
      setPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => setPage(1), [year, month, status]);

  const className = (id: string) => classes.find((c) => c.id === id)?.name || 'Unknown';
  const years = useMemo(() => [...new Set(fees.map((f) => f.month.slice(0, 4)))].sort().reverse(), [fees]);

  const rows = useMemo(
    () =>
      fees.filter((f) => {
        if (year !== ALL && !f.month.startsWith(year)) return false;
        if (month !== ALL && f.month.slice(5, 7) !== month) return false;
        if (status !== ALL && feeStatus(f) !== status) return false;
        return true;
      }),
    [fees, year, month, status]
  );

  const expected = rows.reduce((a, f) => a + Number(f.amount), 0);
  const collected = rows.reduce((a, f) => a + Number(f.paid), 0);
  const outstanding = expected - collected;
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const inClass = initialClass !== ALL;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="All payment records"
      icon="ti ti-receipt-2 text-lg"
    >
      {inClass && (
        <div className="text-[13px] text-muted -mt-2 mb-3">Showing {className(initialClass)} only.</div>
      )}

      <div className="grid gap-2.5 mb-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
        <div className="bg-card2 border border-border rounded-lg px-3 py-2">
          <div className="text-[13px] uppercase tracking-wide text-muted">Expected</div>
          <div className="text-base font-bold text-foreground">LKR {expected.toLocaleString()}</div>
        </div>
        <div className="bg-card2 border border-border rounded-lg px-3 py-2">
          <div className="text-[13px] uppercase tracking-wide text-muted">Paid</div>
          <div className="text-base font-bold text-green">LKR {collected.toLocaleString()}</div>
        </div>
        <div className="bg-card2 border border-border rounded-lg px-3 py-2">
          <div className="text-[13px] uppercase tracking-wide text-muted">Outstanding</div>
          <div className="text-base font-bold" style={{ color: outstanding > 0 ? 'var(--red)' : 'var(--muted-foreground)' }}>
            LKR {outstanding.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="flex gap-2 mb-3 flex-wrap">
        <select className={sel} value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">
          <option value={ALL}>All years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select className={sel} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
          <option value={ALL}>All months</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={String(i + 1).padStart(2, '0')}>
              {m}
            </option>
          ))}
        </select>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value={ALL}>Any status</option>
          <option value="paid">Paid</option>
          <option value="unpaid">Unpaid</option>
        </select>
      </div>

      <div className="border border-border rounded-lg overflow-x-auto bg-card">
        <table className="w-full border-collapse min-w-[640px]">
          <thead>
            <tr className="text-left uppercase tracking-wide text-muted border-b border-border">
              {['Month', 'Class', 'Amount', 'Paid', 'Method', 'Date', 'Status'].map((h) => (
                <th key={h} className="px-3 py-2.5 text-[13px] font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center text-muted py-8 text-[13px]">
                  No fee records match these filters.
                </td>
              </tr>
            ) : (
              pageRows.map((f) => (
                <tr key={f.id} className="border-b border-border/60 last:border-none">
                  <td className="px-3 py-2.5 text-[13px]">{fmtMonth(f.month)}</td>
                  <td className="px-3 py-2.5 text-[13px] text-muted">{className(f.classId)}</td>
                  <td className="px-3 py-2.5 text-[13px]">{Number(f.amount).toLocaleString()}</td>
                  <td className={`px-3 py-2.5 text-[13px] ${f.paid > 0 ? 'text-green' : 'text-muted'}`}>
                    {Number(f.paid).toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 text-[13px] text-muted">{f.method || '—'}</td>
                  <td className="px-3 py-2.5 text-[13px] text-muted">{f.paidDate || '—'}</td>
                  <td className="px-3 py-2.5 text-[13px]">
                    <FeeBadge status={feeStatus(f)} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Pagination total={rows.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </div>

      <div className="flex justify-end mt-4">
        <button className="btn btn-outline" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
