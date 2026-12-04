'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  subscribeClasses,
  subscribeAllSchedules,
  updateClass,
  deleteClass,
  type ClassDoc,
  type ClassStudent,
  type SchedulesMap,
} from '@/lib/classesApi';
import { subscribeStudents } from '@/lib/studentsApi';
import { getClassDefaultDates } from '@/lib/dateUtils';
import ClassFormModal, { DAY_OPTIONS } from '@/components/ClassFormModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import { useToast } from '@/context/ToastContext';

function IconText({
  src,
  size = 14,
  children,
}: {
  src: string;
  size?: number;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="flex w-4 shrink-0 justify-center opacity-60">
        <Image src={src} alt="" width={size} height={size} />
      </span>
      {children}
    </span>
  );
}

type StatusFilter = 'active' | 'archived' | 'all';

export default function ClassesPage() {
  const { toast } = useToast();
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [schedules, setSchedules] = useState<SchedulesMap>({});
  const [search, setSearch] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [searchExpanded, setSearchExpanded] = useState(false);
  const searchBarRef = useRef<HTMLDivElement | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassDoc | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    const u1 = subscribeClasses(setClasses);
    const u2 = subscribeStudents(setStudents);
    const u3 = subscribeAllSchedules(setSchedules);
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  useEffect(() => {
    if (!searchExpanded) return;
    function handlePointerDown(e: PointerEvent) {
      if (searchBarRef.current && !searchBarRef.current.contains(e.target as Node)) {
        setSearchExpanded(false);
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [searchExpanded]);

  const list = useMemo(() => {
    const q = search.toLowerCase();
    return classes.filter(
      (c) =>
        c.name.toLowerCase().includes(q) &&
        (!dayFilter || c.day === dayFilter) &&
        (statusFilter === 'all' ||
          (statusFilter === 'archived' ? !!c.archived : !c.archived))
    );
  }, [classes, search, dayFilter, statusFilter]);

  function openNew() {
    setEditingClass(null);
    setModalOpen(true);
  }

  function openEdit(c: ClassDoc) {
    setEditingClass(c);
    setModalOpen(true);
  }

  async function handleDelete() {
    if (!confirmId) return;
    const affected = students.filter((s) => s.classIds?.includes(confirmId));
    try {
      await deleteClass(confirmId, affected);
      toast('Class deleted', 'amber');
    } catch {
      toast('Could not delete class', 'red');
    } finally {
      setConfirmId(null);
    }
  }

   async function handleArchive(c: ClassDoc) {
    const archiving = !c.archived;
    try {
      await updateClass(c.id, { archived: archiving });
      toast(archiving ? 'Class archived' : 'Class restored', 'amber');
    } catch {
      toast('Could not update the class', 'red');
    }
  }

  const now = new Date();

  return (
    <div className="light-surface">
      <div className="mb-5 flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Classes</h1>
          <div className="mt-1 text-sm text-muted">All teaching batches</div>
        </div>
        <button type="button" className="btn btn-primary" onClick={openNew}>
          <Image src="/general/add.png" alt="" width={16} height={16} />
          New class
        </button>
      </div>

      {/* Filters */}
      <div
        ref={searchBarRef}
        className="mb-3.5 flex flex-nowrap items-center gap-2"
      >
        <div
          className={`flex min-w-0 items-center rounded-lg border border-border bg-card2 px-2.5 transition-all ${
            searchExpanded ? 'w-full flex-1' : 'flex-1 sm:w-auto sm:flex-initial'
          }`}
        >
          <span className="shrink-0 text-muted">🔍</span>
          <input
            className="min-w-0 w-full border-none bg-transparent px-2 py-1.5 text-sm text-foreground outline-none"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => {
              if (
                typeof window !== 'undefined' &&
                window.matchMedia('(max-width: 639px)').matches
              ) {
                setSearchExpanded(true);
              }
            }}
          />
        </div>
        <select
          className={`max-w-[38%] shrink-0 rounded-lg border border-border bg-card2 px-2.5 py-1.5 text-sm text-foreground sm:max-w-none ${
            searchExpanded ? 'hidden sm:block' : ''
          }`}
          value={dayFilter}
          onChange={(e) => setDayFilter(e.target.value)}
        >
          <option value="">All days</option>
          {DAY_OPTIONS.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <select
          className={`max-w-[32%] shrink-0 rounded-lg border border-border bg-card2 px-2.5 py-1.5 text-sm text-foreground sm:max-w-none ${
            searchExpanded ? 'hidden sm:block' : ''
          }`}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </select>
      </div>

      {list.length === 0 ? (
        <div className="py-11 text-center text-muted">
          <Image
            src="/general/classroom.png"
            alt=""
            width={76}
            height={76}
            loading="eager"
            className="mx-auto mb-2.5"
          />
          <p>No classes. Create one!</p>
        </div>
      ) : (
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))' }}
        >
          {list.map((c) => {
            const studCount = students.filter((s) => s.classIds?.includes(c.id)).length;
            const scheduledThisMonth = getClassDefaultDates(
              c.day,
              now.getFullYear(),
              now.getMonth()
            );
            return (
              <div key={c.id} className="card group relative">
                <Link
                  href={`/dashboard/classes/${c.id}`}
                  className="absolute inset-0"
                  aria-label={c.name}
                />
                <div className="pointer-events-none relative mb-2.5 flex justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/15">
                    <Image src="/general/classroom.png" alt="" width={26} height={26} />
                  </div>
                </div>
                <div className="pointer-events-none relative mb-1 flex items-center gap-2 text-[14px] font-bold text-foreground">
                  {c.name}
                  {c.archived && (
                    <span className="rounded-full bg-amber/15 px-2 py-0.5 text-xs font-medium text-amber">
                      Archived
                    </span>
                  )}
                </div>
                <div className="pointer-events-none relative flex flex-col gap-1 text-xs text-muted">
                 <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                     <IconText src="/general/calendar.png">{c.day}</IconText>
                     <span>·</span>
                     <IconText src="/general/time.png" size={12}>
                       {c.time} ({c.duration || 90} min)
                     </IconText>
                 </div>
                 <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <IconText src="/general/location-pin.png">{c.venue || '—'}</IconText>
                    <span>·</span>
                    <IconText src="/general/coin.png" size={12}>
                      LKR {Number(c.fee || 0).toLocaleString()}/mo
                    </IconText>
                  </div>
                </div>
                <hr className="my-3.5 border-border" />
                <div className="relative flex justify-between text-xs text-muted">
                  <IconText src="/general/student-count.png" size={16}>
                    {studCount}/{c.max}
                  </IconText>
                  <IconText src="/general/number-1.png" size={12}>
                    {scheduledThisMonth.length} sessions this month
                  </IconText>
                </div>
                <div className="relative mt-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm px-2 py-1 text-xs"
                    onClick={(e) => {
                      e.preventDefault();
                      openEdit(c);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger px-2 py-1 text-xs"
                    onClick={(e) => {
                      e.preventDefault();
                      setConfirmId(c.id);
                    }}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    className="ml-auto rounded-md p-1 hover:bg-card2"
                    title={c.archived ? 'Unarchive class' : 'Archive class'}
                    aria-label={c.archived ? 'Unarchive class' : 'Archive class'}
                    onClick={(e) => {
                      e.preventDefault();
                      handleArchive(c);
                    }}
                  >
                    <Image
                      src={c.archived ? '/general/unarchive.png' : '/general/archive.png'}
                      alt=""
                      width={20}
                      height={20}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ClassFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        classDoc={editingClass}
      />

      <ConfirmDialog
        open={!!confirmId}
        title="Delete class?"
        message="Students will be unenrolled. Their fee/attendance records remain."
        onCancel={() => setConfirmId(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}