'use client';
// Classes list page (/dashboard/classes).
// Shows every class as a card, with search, day and status filters,
// and buttons to add, edit, delete and archive classes.
// "use client" above means this page runs in the browser (needed for state and effects).

// React tools: state, side effects, memoised values, DOM reference, and the ReactNode type
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
// Next.js tools: Link for page navigation, Image for optimised images
import Link from 'next/link';
import Image from 'next/image';
// Firestore helpers and types for classes and schedules
import {
  subscribeClasses,
  subscribeAllSchedules,
  updateClass,
  deleteClass,
  type ClassDoc,
  type ClassStudent,
  type SchedulesMap,
} from '@/lib/classesApi';
// Live student list from Firestore (used to count students per class)
import { subscribeStudents } from '@/lib/studentsApi';
// Works out the scheduled dates of a class for a given month
import { getClassDefaultDates } from '@/lib/dateUtils';
// Add/edit form popup, and the list of day names for the day filter
import ClassFormModal, { DAY_OPTIONS } from '@/components/ClassFormModal';
// Yes/No popup used before deleting
import ConfirmDialog from '@/components/ConfirmDialog';
// Small popup messages (success / error)
import { useToast } from '@/context/ToastContext';

// Small helper component: shows a small icon followed by some text.
// Used for the day, time, venue, fee and count lines on each card.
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
      {/* Fixed-width box so icons of different sizes line up */}
      <span className="flex w-4 shrink-0 justify-center opacity-60">
        <Image src={src} alt="" width={size} height={size} />
      </span>
      {children}
    </span>
  );
}

// The three choices in the status dropdown
type StatusFilter = 'active' | 'archived' | 'all';

export default function ClassesPage() {
  // Function to show popup messages
  const { toast } = useToast();
  // Data from Firestore
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [schedules, setSchedules] = useState<SchedulesMap>({});
  // Filter values chosen by the user (search text, day, active/archived)
  const [search, setSearch] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  // Mobile only: true when the search box is stretched to full width
  const [searchExpanded, setSearchExpanded] = useState(false);
  // Reference to the filter bar, used to detect clicks outside it
  const searchBarRef = useRef<HTMLDivElement | null>(null);

  // Popup state: is the form open, which class is being edited (null = new class),
  // and which class is waiting for delete confirmation
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassDoc | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  // Start live listeners when the page opens.
  // Whenever Firestore changes, the state updates and the page refreshes by itself.
  useEffect(() => {
    const u1 = subscribeClasses(setClasses);
    const u2 = subscribeStudents(setStudents);
    const u3 = subscribeAllSchedules(setSchedules);
    // Cleanup: stop the listeners when the user leaves the page
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  // On mobile, shrink the search bar again when the user taps outside it
  useEffect(() => {
    // Nothing to do if the search bar is not expanded
    if (!searchExpanded) return;
    function handlePointerDown(e: PointerEvent) {
      if (searchBarRef.current && !searchBarRef.current.contains(e.target as Node)) {
        setSearchExpanded(false);
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    // Cleanup: remove the listener
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [searchExpanded]);

  // The classes to show after applying all filters.
  // A class is kept only if its name matches the search text, its day matches
  // the day filter (if one is chosen), and its archived status matches the status filter.
  // useMemo means this only re-runs when one of the values below changes.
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

  // Open the form empty, to create a new class
  function openNew() {
    setEditingClass(null);
    setModalOpen(true);
  }

  // Open the form filled with an existing class, to edit it
  function openEdit(c: ClassDoc) {
    setEditingClass(c);
    setModalOpen(true);
  }

  // Delete the class the user confirmed
  async function handleDelete() {
    if (!confirmId) return;
    // Find the students enrolled in this class so they can be unenrolled
    const affected = students.filter((s) => s.classIds?.includes(confirmId));
    try {
      await deleteClass(confirmId, affected);
      toast('Class deleted', 'amber');
    } catch {
      toast('Could not delete class', 'red');
    } finally {
      // Close the confirm popup whether it worked or not
      setConfirmId(null);
    }
  }

   // Archive an active class, or restore an archived one (it flips the current state)
   async function handleArchive(c: ClassDoc) {
    const archiving = !c.archived;
    try {
      await updateClass(c.id, { archived: archiving });
      toast(archiving ? 'Class archived' : 'Class restored', 'amber');
    } catch {
      toast('Could not update the class', 'red');
    }
  }

  // Current date, used to count this month's sessions on each card
  const now = new Date();

  return (
    <div className="light-surface">
      {/* Page header: title and "New class" button */}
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
        {/* Search box (grows to full width on mobile when focused) */}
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
              // Only expand the search box on small (mobile) screens
              if (
                typeof window !== 'undefined' &&
                window.matchMedia('(max-width: 639px)').matches
              ) {
                setSearchExpanded(true);
              }
            }}
          />
        </div>
        {/* Day dropdown (hidden on mobile while the search box is expanded) */}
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
        {/* Status dropdown: Active / Archived / All (also hidden while search is expanded) */}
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

      {/* Empty state if no class matches, otherwise the grid of class cards */}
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
        // Responsive grid: as many columns as fit, each at least 270px wide
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))' }}
        >
          {list.map((c) => {
            // How many students are enrolled in this class
            const studCount = students.filter((s) => s.classIds?.includes(c.id)).length;
            // The dates this class is scheduled on in the current month
            const scheduledThisMonth = getClassDefaultDates(
              c.day,
              now.getFullYear(),
              now.getMonth()
            );
            return (
              <div key={c.id} className="card group relative">
                {/* Invisible link covering the whole card: clicking the card opens the class detail page */}
                <Link
                  href={`/dashboard/classes/${c.id}`}
                  className="absolute inset-0"
                  aria-label={c.name}
                />
                {/* Class icon (pointer-events-none lets clicks pass through to the link above) */}
                <div className="pointer-events-none relative mb-2.5 flex justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/15">
                    <Image src="/general/classroom.png" alt="" width={26} height={26} />
                  </div>
                </div>
                {/* Class name, with an "Archived" badge if archived */}
                <div className="pointer-events-none relative mb-1 flex items-center gap-2 text-[14px] font-bold text-foreground">
                  {c.name}
                  {c.archived && (
                    <span className="rounded-full bg-amber/15 px-2 py-0.5 text-xs font-medium text-amber">
                      Archived
                    </span>
                  )}
                </div>
                {/* Class details: day, time, venue and monthly fee */}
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
                {/* Footer numbers: students enrolled out of the maximum, and sessions this month */}
                <div className="relative flex justify-between text-xs text-muted">
                  <IconText src="/general/student-count.png" size={16}>
                    {studCount}/{c.max}
                  </IconText>
                  <IconText src="/general/number-1.png" size={12}>
                    {scheduledThisMonth.length} sessions this month
                  </IconText>
                </div>
                {/* Action buttons. e.preventDefault() stops the click from also opening the card link */}
                <div className="relative mt-3 flex items-center gap-1.5">
                  {/* Edit: opens the form with this class's data */}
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
                  {/* Delete: asks for confirmation first */}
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
                  {/* Archive / unarchive icon button (pushed to the right) */}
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

      {/* Add / edit form popup (editingClass is null when creating a new class) */}
      <ClassFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        classDoc={editingClass}
      />

      {/* Delete confirmation popup */}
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