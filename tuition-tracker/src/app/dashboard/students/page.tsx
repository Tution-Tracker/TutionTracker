'use client';

// React tools: state, side effects (useEffect) and saved calculations (useMemo)
import { useEffect, useMemo, useState } from 'react';
// Next.js tools: Link (page navigation) and Image (optimised images)
import Link from 'next/link';
import Image from 'next/image';
// Add / edit student form popup
import StudentFormModal from '@/components/StudentFormModal';
// Yes / No popup used before deleting
import ConfirmDialog from '@/components/ConfirmDialog';
// Firestore functions: live student list, and delete a student
import { subscribeStudents, deleteStudent } from '@/lib/studentsApi';
// Student type (used for type checking only)
import type { Student } from '@/types/student';
// Firestore function: live class list (used to show class names)
import { subscribeClasses, type ClassDoc } from '@/lib/classesApi';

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

// The Students list page (/dashboard/students)
export default function StudentsPage() {
  // Is the add/edit form open?
  const [modalOpen, setModalOpen] = useState(false);
  // Student being edited (null = adding a new student)
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  // Student waiting for delete confirmation (null = none)
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  // True while the delete is running
  const [deleting, setDeleting] = useState(false);
  // All students from Firestore
  const [students, setStudents] = useState<Student[]>([]);
  // All classes (used to show class names)
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  // True until the first student list arrives
  const [loading, setLoading] = useState(true);
  // Error message to show (empty text = no error)
  const [loadError, setLoadError] = useState('');
  // Text typed in the search box
  const [search, setSearch] = useState('');

  // Start a live listener for students when the page opens
  useEffect(() => {
      const unsubscribe = subscribeStudents((list) => {
      // Each time Firestore changes: save the new list and stop showing "Loading…"
      setStudents(list as Student[]);
      setLoading(false);
    });
    // Cleanup: stop the students listener when leaving the page
    return () => unsubscribe();
  }, []);

  // Start a live listener for classes when the page opens
  useEffect(() => {
    const unsubscribe = subscribeClasses(setClasses);
    // Cleanup: stop the classes listener when leaving the page
    return () => unsubscribe();
  }, []);

  // Lookup table from class id to class name (so each student's class badges can show names)
  const classNameById = useMemo(() => {
    const map: Record<string, string> = {};
    classes.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [classes]);

  // Students that match the search text (name, email, NIC or phone); everyone if the search is empty
  const filtered = useMemo(() => {
    // Search text without extra spaces, in lower case, so capital letters don't matter
    const q = search.trim().toLowerCase();
    if (!q) return students;

    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.nic || '').toLowerCase().includes(q) ||
        (s.phone || '').includes(q)
    );
  }, [students, search]);

  // Text under the title: "Loading…", or "x of y shown" while searching, or the total enrolled
  const countText = loading
    ? 'Loading…'
    : search.trim()
      ? `${filtered.length} of ${students.length} shown`
      : `${students.length} enrolled`;

  // Open the form empty, to add a new student
  function openAdd() {
    setEditingStudent(null);
    setModalOpen(true);
  }

  // Open the form filled with this student's data, to edit them
  function openEdit(s: Student) {
    setEditingStudent(s);
    setModalOpen(true);
  }

  // Delete the student the user confirmed
  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteStudent(deleteTarget.id);
    } catch (err) {
      console.error(err);
      setLoadError('Could not delete the student. Check the browser console.');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  // Everything below is what appears on the screen
  return (
    <div>
      {/* Page header: title, student count and the Add button */}
      <div className="mb-5 flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold">Students</h1>
          <div className="mt-1 text-sm text-gray-500">{countText}</div>
        </div>
        <button
          className="btn btn-primary"
          onClick={openAdd}
        >
          <Image src="/general/add.png" alt="" width={16} height={16} />
          Add student
        </button>
      </div>

      {/* Error message (only shows when there is one) */}
      {loadError && <p className="mb-3 text-sm text-red-600">{loadError}</p>}

      {/* Search box */}
      <div className="mb-3">
        <input
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm"
          placeholder="Search name, phone, email, NIC…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Students table (scrolls sideways on small screens) */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full border-collapse">
          {/* Column headings */}
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
              <th className="px-3 py-2.5">Student</th>
              <th className="px-3 py-2.5">Email</th>
              <th className="px-3 py-2.5">NIC</th>
              <th className="px-3 py-2.5">Phone</th>
              <th className="px-3 py-2.5">Classes</th>
              <th className="px-3 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {/* Empty message, or one row per student */}
            {!loading && filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-sm text-gray-500">
                  {students.length === 0
                    ? 'No students yet. Click "Add student" to enroll one.'
                    : 'No students match your search.'}
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="border-b border-border/60 last:border-none hover:bg-white/[0.02]">
                  {/* Name cell: avatar with initials, the name (links to the student's page) and school/grade */}
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-accent/20 text-accent2 flex items-center justify-center text-xs font-bold shrink-0">
                        {initials(s.name)}
                      </div>
                      <div>
                         <Link
                           href={`/dashboard/students/${s.id}`}
                           className="text-sm font-medium hover:underline"
                         >
                           {s.name}
                         </Link>
                        <div className="text-xs text-gray-500">
                          {s.school || ''}
                          {s.grade ? ` · ${s.grade}` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  {/* Email, NIC and phone (a dash if missing) */}
                  <td className="px-3 py-2.5 text-xs text-gray-600">{s.email || '—'}</td>
                  <td className="px-3 py-2.5 text-xs text-gray-600">{s.nic || '—'}</td>
                  <td className="px-3 py-2.5 text-xs text-gray-600">{s.phone || '—'}</td>
                  {/* Classes cell: a badge for each class the student is in (a dash if none) */}
                  <td className="px-3 py-2.5 text-xs text-gray-600">
                    {s.classIds.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {/* Only show classes that still exist */}
                        {s.classIds
                          .filter((id) => classNameById[id])
                          .map((id) => (
                            <span key={id} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">
                              {classNameById[id]}
                            </span>
                          ))}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  {/* Edit and Delete buttons */}
                  <td className="px-3 py-2.5">
                    <div className="flex gap-1.5">
                      {/* Edit: opens the form with this student's data */}
                      <button
                        className="btn btn-outline btn-sm text-xs px-2 py-1"
                        onClick={() => openEdit(s)}
                      >
                        Edit
                      </button>
                       {/* Delete: asks for confirmation first */}
                       <button
                        className="btn btn-danger px-2 py-1 text-xs"
                        onClick={() => setDeleteTarget(s)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / edit student form popup (editingStudent is null when adding) */}
      <StudentFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        student={editingStudent}
        allStudents={students}
        classes={classes}
      />

      {/* Delete confirmation popup (shows a busy state while deleting) */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete student?"
        message={`This permanently removes ${deleteTarget?.name ?? 'this student'}'s profile. This cannot be undone.`}
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}