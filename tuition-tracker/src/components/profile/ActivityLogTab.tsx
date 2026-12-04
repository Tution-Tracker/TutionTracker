
'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  documentId,
  getCountFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type Timestamp,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';
import type { AuditKind, AuditLogEntry } from '@/types';
import Pagination from './Pagination';

const PAGE_SIZE = 40;

type LogFilter = 'all' | AuditKind;

const FILTERS: { id: LogFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'signin', label: 'Sign-ins' },
  { id: 'change', label: 'Changes' },
  { id: 'security', label: 'Security' },
  { id: 'data', label: 'Data' },
];

const KIND_STYLE: Record<AuditKind, { icon: string; cls: string }> = {
  signin: {
    icon: 'ti ti-key text-lg',
    cls: 'bg-accent/10 text-accent2',
  },
  change: {
    icon: 'ti ti-edit text-lg',
    cls: 'bg-green/10 text-green',
  },
  security: {
    icon: 'ti ti-shield text-lg',
    cls: 'bg-amber/10 text-amber',
  },
  data: {
    icon: 'ti ti-database text-lg',
    cls: 'bg-red/10 text-red',
  },
};

function fmtWhen(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';

  const d = ts.toDate();

  const date = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const time = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  return `${date}, ${time}`;
}

export default function ActivityLogTab() {
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);

  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const [filter, setFilter] = useState<LogFilter>('all');
  const [search, setSearch] = useState('');

  // Stores the last document of each previous page.
  const [cursors, setCursors] = useState<
    Record<number, QueryDocumentSnapshot<DocumentData>>
  >({});

  const pageCursor = page === 1 ? null : cursors[page];

  // Get total number of matching documents.
  useEffect(() => {
    let active = true;

    async function loadCount() {
      try {
        const constraints: QueryConstraint[] = [];

        if (filter !== 'all') {
          constraints.push(where('kind', '==', filter));
        }

        const countQuery = query(
          collection(db, 'auditLogs'),
          ...constraints
        );

        const result = await getCountFromServer(countQuery);

        if (active) {
          setTotal(result.data().count);
        }
      } catch {
        if (active) {
          setError('Could not count activity log entries.');
        }
      }
    }

    loadCount();

    return () => {
      active = false;
    };
  }, [filter]);

  // Listen only to the current page (maximum 40 documents).
  useEffect(() => {
    setLoaded(false);
    setError('');

    const constraints: QueryConstraint[] = [];

    if (filter !== 'all') {
      constraints.push(where('kind', '==', filter));
    }

    constraints.push(
      orderBy('at', 'desc'),
      orderBy(documentId(), 'desc')
    );

    if (pageCursor) {
      constraints.push(startAfter(pageCursor));
    }

    constraints.push(limit(PAGE_SIZE));

    const q = query(
      collection(db, 'auditLogs'),
      ...constraints
    );

    return onSnapshot(
      q,
      (snap) => {
        const data = snap.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as AuditLogEntry[];

        setRows(data);

        // Save cursor for the next page.
        if (snap.docs.length > 0) {
          const lastDoc = snap.docs[snap.docs.length - 1];

          setCursors((previous) => {
            if (previous[page + 1] === lastDoc) {
              return previous;
            }

            return {
              ...previous,
              [page + 1]: lastDoc,
            };
          });
        }

        setLoaded(true);
      },
      (subscriptionError) => {
        console.error('Activity log subscription failed:', subscriptionError);
        setError(
          subscriptionError.code === 'failed-precondition'
            ? 'This activity log filter needs a Firestore composite index. Deploy firestore.indexes.json and try again.'
            : subscriptionError.code === 'permission-denied'
              ? 'Firestore denied access to the activity log. Check the published security rules.'
              : 'Could not load the activity log. Check the browser console for details.'
        );
        setLoaded(true);
      }
    );
  }, [page, filter, pageCursor]);

  // Search within the currently loaded page.
  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();

    if (!s) return rows;

    return rows.filter((r) =>
      `${r.summary} ${r.actorLabel} ${r.entityName}`
        .toLowerCase()
        .includes(s)
    );
  }, [rows, search]);

  function changeFilter(next: LogFilter) {
    setFilter(next);
    setPage(1);
    setCursors({});
    setRows([]);
  }

  function changeSearch(value: string) {
    setSearch(value);
    setPage(1);
    setCursors({});
  }

  function changePage(nextPage: number) {
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    if (nextPage < 1 || nextPage > totalPages) return;

    if (nextPage > 1 && !cursors[nextPage]) return;

    setPage(nextPage);
  }

  return (
    <div className="card">
      <div className="text-sm font-semibold text-white">
        Activity log
      </div>

      <div className="text-sm text-muted mt-1 mb-3.5">
        A permanent history of important changes, what was created,
        edited, cancelled, deleted or reversed and who signed in
        and when. Entries can't be edited or deleted.
      </div>

      <div className="flex flex-wrap gap-2 items-center mb-3.5">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => changeFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                filter === f.id
                  ? ' border-accent2/40 text-accent2 font-semibold'
                  : 'border-border text-muted hover:text-foreground hover:bg-card2'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center bg-card2 border border-border rounded-lg px-2.5 ml-auto">
          <span className="text-muted">
            <i className="ti ti-search" />
          </span>

          <input
            className="border-none bg-transparent px-2 py-1.5 text-sm outline-none text-slate-200 !w-44"
            placeholder="Search log…"
            value={search}
            onChange={(e) => changeSearch(e.target.value)}
          />
        </div>
      </div>

      {error && (
        <div className="text-sm text-red mb-3">{error}</div>
      )}

      {!loaded && (
        <div className="text-sm text-muted">Loading…</div>
      )}

      {loaded && !error && visible.length === 0 && (
        <div className="text-sm text-muted py-6 text-center">
          Nothing to show yet.
        </div>
      )}

      <ul className="divide-y divide-border">
        {visible.map((r) => {
          const st = KIND_STYLE[r.kind] || KIND_STYLE.change;

          return (
            <li
              key={r.id}
              className="py-2.5 flex items-start gap-3"
            >
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-[13px] shrink-0 ${st.cls}`}
              >
                <i className={st.icon} aria-hidden="true" />
              </span>

              <div className="min-w-0 flex-1">
                <div className="text-sm text-white break-words">
                  {r.summary}
                </div>

                <div className="text-[13px] text-muted mt-0.5">
                  {fmtWhen(r.at)} · {r.actorLabel}
                  {r.actorRole === 'student' ? ' (student)' : ''}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {loaded && !error && (
        <Pagination
          total={total}
          page={page}
          pageSize={PAGE_SIZE}
          onPageChange={changePage}
        />
      )}
    </div>
  );
}
