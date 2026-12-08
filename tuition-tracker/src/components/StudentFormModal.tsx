'use client';

// React tools: state and side effects (useEffect)
import { useEffect, useState } from 'react';
// Type for input change events (type checking only)
import type { ChangeEvent } from 'react';
// The popup window this form sits inside
import Modal from '@/components/Modal';
// Firestore functions: create a student, update a student
import { addStudent, updateStudent } from '@/lib/studentsApi';
// Student types (type checking only)
import type { NewStudent, Student } from '@/types/student';
// Class type (type checking only)
import type { ClassDoc } from '@/lib/classesApi';

// The values typed into the form (all text, except classIds which is a list of class ids)
type FormState = {
  first: string;
  last: string;
  email: string;
  nic: string;
  phone: string;
  parent: string;
  school: string;
  grade: string;
  classIds: string[];
  enrollDate: string;
  notes: string;
  billingStatus: string;
};

// Props: the things the parent page passes in to this popup
type StudentFormModalProps = {
  // Is the popup visible?
  open: boolean;
  // Function to call to close the popup
  onClose: () => void;
  // Student to edit (null = add a new student)
  student: Student | null;
  // All students, used to catch duplicate emails
  allStudents?: Student[];
  // All classes, used for the class dropdown
  classes?: ClassDoc[];
  // Class to pre-select for a new student (used from the class detail page)
  defaultClassId?: string;
};

// Today's date as YYYY-MM-DD, in the user's own timezone.
function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// A blank form (enrolled date starts as today, fees start as Normal)
function emptyForm(): FormState {
  return {
    first: '',
    last: '',
    email: '',
    nic: '',
    phone: '',
    parent: '',
    school: '',
    grade: '',
    classIds: [],
    enrollDate: todayLocal(),
    notes: '',
    billingStatus: 'none',
  };
}

// Shared styling for the text boxes and labels, so every field looks the same
const inputClass = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
const labelClass = 'mb-1 block text-sm font-medium';

// The add / edit student form popup
export default function StudentFormModal({
  open,
  onClose,
  student,
  // Defaults are empty lists, so the form still works if these aren't passed in
  allStudents = [],
  classes = [],
  defaultClassId,
}: StudentFormModalProps) {
  // The current values in the form
  const [form, setForm] = useState<FormState>(emptyForm());
  // True while saving to Firestore
  const [saving, setSaving] = useState(false);
  // Error message shown at the bottom of the form (empty text = no error)
  const [error, setError] = useState('');

  // Every time the popup opens, start with a clean form.
  useEffect(() => {
    // Do nothing while the popup is closed
    if (!open) return;
    setError('');

    // Editing: fill the form with the student's data (the name is split into first and last)
    if (student) {
      // First word = first name, everything else = last name
      const [first, ...rest] = student.name.split(' ');
      setForm({
        first: first || '',
        last: rest.join(' '),
        email: student.email || '',
        nic: student.nic || '',
        phone: student.phone || '',
        parent: student.parent || '',
        school: student.school || '',
        grade: student.grade || '',
        classIds: student.classIds || [],
        enrollDate: student.enrollDate || '',
        notes: student.notes || '',
        billingStatus: student.billingStatus || 'none',
      });
    } else {
      // Adding: start with a blank form (with the default class selected, if one was given)
      setForm({ ...emptyForm(), classIds: defaultClassId ? [defaultClassId] : [] });
    }
    }, [open, student, defaultClassId]);

  // Runs when any text box or dropdown changes: updates the matching form field
  function handleChange(
    e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) {
    // name = which field changed, value = what was typed or chosen
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  // Add a class to the student's list (ignores an empty choice or a class already added)
  function addClassId(id: string) {
    if (!id) return;
    setForm((prev) =>
      prev.classIds.includes(id) ? prev : { ...prev, classIds: [...prev.classIds, id] }
    );
  }

  // Remove a class from the student's list
  function removeClassId(id: string) {
    setForm((prev) => ({ ...prev, classIds: prev.classIds.filter((c) => c !== id) }));
  }

  // Check the form, then save the student (update if editing, add if new)
  async function handleSave() {
    setError('');

    // Both names are required
    if (!form.first.trim() || !form.last.trim()) {
      setError('Please enter the first and last name.');
      return;
    }

    // Email + NIC are the student's login details for the student portal.
    if (!form.email.trim() || !form.nic.trim()) {
      setError('Email and NIC are required. The student logs in with them.');
      return;
    }

    // Email in lower case, so capital letters don't matter
    const emailLower = form.email.trim().toLowerCase();

    // Basic format check — must contain @ and at least one dot after it
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
      setError('Please enter a valid email address (e.g. student@example.com).');
      return;
    }

    // Two students with the same email would make login ambiguous.
    const clash = allStudents.find(
      (s) => s.email.trim().toLowerCase() === emailLower && s.id !== student?.id
    );
    // Another student already uses this email: show an error and stop
    if (clash) {
      setError(`That email is already used by ${clash.name}.`);
      return;
    }

    // The cleaned-up student data to save (extra spaces removed, first and last name joined)
    const data: NewStudent = {
      classIds: form.classIds,
      name: `${form.first.trim()} ${form.last.trim()}`,
      email: emailLower,
      nic: form.nic.trim(),
      phone: form.phone.trim(),
      parent: form.parent.trim(),
      school: form.school.trim(),
      grade: form.grade.trim(),
      enrollDate: form.enrollDate,
      notes: form.notes.trim(),
      // Only "free" or "none" are allowed
      billingStatus: form.billingStatus === 'free' ? 'free' : 'none',
    };

    // Show the saving state while talking to Firestore
    setSaving(true);
    try {
      // Editing: update the existing student; otherwise add a new one
      if (student) {
        await updateStudent(student.id, data);
      } else {
        await addStudent(data);
      }
      // Saved: close the popup
      onClose();
    } catch (err) {
      // Log the real error for debugging, and show a friendly message to the user
      console.error(err);
      setError('Something went wrong saving the student. Check the browser console.');
    } finally {
      setSaving(false);
    }
  }

  // Classes that are not archived (only these can be chosen)
  const activeClasses = classes.filter((c) => !c.archived);
  // Active classes the student is not in yet (the dropdown options)
  const availableClasses = activeClasses.filter((c) => !form.classIds.includes(c.id));

  // Everything below is what appears on the screen (the title changes between Edit and Enroll)
  return (
    <Modal open={open} onClose={onClose} title={student ? 'Edit student' : 'Enroll student'}>
      {/* First name and last name */}
      <div className="grid grid-cols-2 gap-3">
        <div className="form-group">
          <label className={labelClass}>First name</label>
          <input
            className={inputClass}
            name="first"
            value={form.first}
            onChange={handleChange}
            placeholder="Kasun"
          />
        </div>
        <div className="form-group">
          <label className={labelClass}>Last name</label>
          <input
            className={inputClass}
            name="last"
            value={form.last}
            onChange={handleChange}
            placeholder="Perera"
          />
        </div>
      </div>

      {/* Email and NIC (both required: the student logs in with them) */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="form-group">
          <label className={labelClass}>Email *</label>
          <input
            className={inputClass}
            type="email"
            name="email"
            value={form.email}
            onChange={handleChange}
            placeholder="student@example.com"
          />
        </div>
        <div className="form-group">
          <label className={labelClass}>NIC *</label>
          <input
            className={inputClass}
            name="nic"
            value={form.nic}
            onChange={handleChange}
            placeholder="200012345678"
          />
        </div>
      </div>

      {/* Phone and parent phone */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="form-group">
          <label className={labelClass}>Phone</label>
          <input
            className={inputClass}
            name="phone"
            value={form.phone}
            onChange={handleChange}
          />
        </div>
        <div className="form-group">
          <label className={labelClass}>Parent phone</label>
          <input
            className={inputClass}
            name="parent"
            value={form.parent}
            onChange={handleChange}
          />
        </div>
      </div>

      {/* School and grade */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="form-group">
          <label className={labelClass}>School</label>
          <input
            className={inputClass}
            name="school"
            value={form.school}
            onChange={handleChange}
          />
        </div>
        <div className="form-group">
          <label className={labelClass}>Grade</label>
          <input
            className={inputClass}
            name="grade"
            value={form.grade}
            onChange={handleChange}
          />
        </div>
      </div>

      {/* Classes: a dropdown to add classes, and a badge for each chosen class */}
      <div className="mt-3 form-group">
        <label className={labelClass}>Classes</label>
                {/* Three cases: no active classes, a dropdown of classes still available, or a message that every class is already chosen */}
                {activeClasses.length === 0 ? (
          <p className="text-xs text-gray-500">
            No active classes.
          </p>
        ) : availableClasses.length > 0 ? (
          <select
            className={inputClass}
            value=""
            onChange={(e) => addClassId(e.target.value)}
          >
            <option value="">— Add a class —</option>
            {availableClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-gray-500">
            This student is already in every active class.
          </p>
        )}

        {/* Badges for the chosen classes, each with a × button to remove it */}
        {form.classIds.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {form.classIds.map((id) => {
              // Find the class for this id
              const c = classes.find((x) => x.id === id);
              // Skip classes that no longer exist
              if (!c) return null;
              return (
                <span
                  key={id}
                  className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs"
                >
                  {c.name}
                  {c.archived && <span className="text-gray-500">(archived)</span>}
                  <button
                    type="button"
                    aria-label={`Remove ${c.name}`}
                    className="text-gray-500 hover:text-black"
                    onClick={() => removeClassId(id)}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Fees: normal (fees apply) or free (no fees tracked) */}
      <div className="mt-3 form-group">
        <label className={labelClass}>Fees</label>
        <select
          className={inputClass}
          name="billingStatus"
          value={form.billingStatus}
          onChange={handleChange}
        >
          <option value="none">Normal (fees apply)</option>
          <option value="free">Free (no fees tracked)</option>
        </select>
      </div>

      {/* Enrolled date */}
      <div className="mt-3 form-group">
        <label className={labelClass}>Enrolled date</label>
        <input
          className={inputClass}
          type="date"
          name="enrollDate"
          value={form.enrollDate}
          onChange={handleChange}
        />
      </div>

      {/* Notes */}
      <div className="mt-3 form-group">
        <label className={labelClass}>Notes</label>
        <textarea
          className={inputClass}
          rows={2}
          name="notes"
          value={form.notes}
          onChange={handleChange}
        />
      </div>

      {/* Error message (only shows when there is one) */}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {/* Cancel and Save buttons (Save is disabled while saving) */}
      <div className="mt-5 flex justify-end gap-2">
        <button
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm"
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          className="btn btn-primary"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  );
}