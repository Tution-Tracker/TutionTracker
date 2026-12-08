'use client';

// React tool: state
import { useState } from 'react';
// The popup window this form sits inside
import Modal from '@/components/Modal';
// Popup messages (success / error)
import { useToast } from '@/context/ToastContext';
// Loads the tutor's profile (its saved places are suggested in the Venue box)
import { useAdminProfile } from '@/lib/useAdminProfile';
// Firestore functions: create a class and update a class (plus their types)
import { addClass, updateClass, type ClassDoc, type ClassInput } from '@/lib/classesApi';

// Days of the week for the day dropdown (also used by the day filter on the Classes page)
export const DAY_OPTIONS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

// The values in the form (duration, fee and max can be text while typing, and are turned into numbers when saving)
type ClassFormState = {
  name: string;
  day: string;
  time: string;
  duration: number | string;
  fee: number | string;
  venue: string;
  max: number | string;
};

// Starting values for a new class (Monday, 09:00, 90 minutes, max 30 students)
const emptyForm: ClassFormState = {
  name: '',
  day: 'Monday',
  time: '09:00',
  duration: 90,
  fee: '',
  venue: '',
  max: 30,
};

// Turns an existing class into form values, for editing (with default values for anything missing)
function formFromClass(c: ClassDoc): ClassFormState {
  return {
    name: c.name,
    day: c.day,
    time: c.time,
    duration: c.duration || 90,
    fee: c.fee,
    venue: c.venue || '',
    max: c.max || 30,
  };
}

// Props: the things the parent page passes in to this popup
type ClassFormModalProps = {
  // Is the popup visible?
  open: boolean;
  // Function to call to close the popup
  onClose: () => void;
  // Class to edit (null = create a new class)
  classDoc: ClassDoc | null;
};

// The outer component only decides "show or don't show".
// While closed it renders nothing, so the form below is removed from the page.
// Each time it opens, ClassForm is created fresh, so its state starts clean.
export default function ClassFormModal({ open, onClose, classDoc }: ClassFormModalProps) {
  // Popup closed: show nothing
  if (!open) return null;
  // Popup open: show the form
  return <ClassForm onClose={onClose} classDoc={classDoc} />;
}

// The actual form, used both for creating a new class and for editing an existing one
function ClassForm({
  onClose,
  classDoc,
}: {
  onClose: () => void;
  classDoc: ClassDoc | null;
}) {
  // Function that shows a popup message
  const { toast } = useToast();
  // The tutor's profile (its saved places are suggested in the Venue box)
  const { profile: adminProfile } = useAdminProfile();
  // The form values: filled from the class when editing, blank when creating
  const [form, setForm] = useState<ClassFormState>(() =>
    classDoc ? formFromClass(classDoc) : emptyForm
  );
  // True while saving to Firestore
  const [saving, setSaving] = useState(false);

  // Check the form, then save the class (update if editing, create if new)
  async function handleSave() {
    // Name and fee are required
    if (!form.name.trim() || form.fee === '' || form.fee == null) {
      toast('Please fill name and fee', 'amber');
      return;
    }
    // Show the saving state while talking to Firestore
    setSaving(true);
    try {
      // Cleaned-up class data: text trimmed, numbers converted (using a default value if the box is empty or invalid)
      const data: ClassInput = {
        name: form.name.trim(),
        day: form.day,
        time: form.time,
        duration: parseInt(String(form.duration), 10) || 90,
        fee: parseInt(String(form.fee), 10) || 0,
        venue: form.venue.trim(),
        max: parseInt(String(form.max), 10) || 30,
      };
      // Editing: update the existing class; otherwise create a new one
      if (classDoc) {
        await updateClass(classDoc.id, data);
        toast('Class updated!');
      } else {
        await addClass(data);
        toast('Class created!');
      }
      // Saved: close the popup
      onClose();
    } catch {
      // Saving failed: tell the user
      toast('Something went wrong saving the class', 'red');
    } finally {
      // Always turn off the saving state, whether saving worked or not
      setSaving(false);
    }
  }

  // Everything below is what appears on the screen (the title changes between Edit and New)
  return (
    <Modal open onClose={onClose} title={classDoc ? 'Edit class' : 'New class'} icon="📚">
      {/* Class name (each box in this form updates its own field in the form state as you type) */}
      <div className="form-group pt-1">
        <label>Class / subject name</label>
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="A/L Physics – Batch B"
        />
      </div>
      {/* Day of the week and start time */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <div className="form-group">
          <label>Weekly day</label>
          <select value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>
            {DAY_OPTIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>
        <div className="form-group pt-1">
          <label>Start time</label>
          <input
            type="time"
            value={form.time}
            onChange={(e) => setForm({ ...form, time: e.target.value })}
          />
        </div>
      </div>
      {/* Duration and monthly fee */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <div className="form-group">
          <label>Duration (min)</label>
          <input
            type="number"
            value={form.duration}
            onChange={(e) => setForm({ ...form, duration: e.target.value })}
          />
        </div>
        <div className="form-group pt-1">
          <label>Monthly fee (LKR)</label>
          <input
            type="number"
            value={form.fee}
            onChange={(e) => setForm({ ...form, fee: e.target.value })}
            placeholder="3500"
          />
        </div>
      </div>
      {/* Venue: free text, with the tutor's saved places offered as suggestions */}
      <div className="form-group pt-1">
        <label>Venue</label>
        <input
          value={form.venue}
          onChange={(e) => setForm({ ...form, venue: e.target.value })}
                    placeholder="Room 1"
          list="venue-options"
        />
        {/* Suggestion list for the Venue box (the tutor's saved places) */}
        <datalist id="venue-options">
          {(adminProfile?.places || []).map((place) => (
            <option key={place.id} value={place.name} />
          ))}
        </datalist>
      </div>
      {/* Maximum number of students */}
      <div className="form-group pt-1">
        <label>Max students</label>
        <input
          type="number"
          value={form.max}
          onChange={(e) => setForm({ ...form, max: e.target.value })}
        />
      </div>
      {/* Cancel and Save buttons (Save is disabled while saving) */}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  );
}