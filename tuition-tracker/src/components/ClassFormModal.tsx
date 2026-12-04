'use client';

import { useState } from 'react';
import Modal from '@/components/Modal';
import { useToast } from '@/context/ToastContext';
import { useAdminProfile } from '@/lib/useAdminProfile';
import { addClass, updateClass, type ClassDoc, type ClassInput } from '@/lib/classesApi';

export const DAY_OPTIONS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

type ClassFormState = {
  name: string;
  day: string;
  time: string;
  duration: number | string;
  fee: number | string;
  venue: string;
  max: number | string;
};

const emptyForm: ClassFormState = {
  name: '',
  day: 'Monday',
  time: '09:00',
  duration: 90,
  fee: '',
  venue: '',
  max: 30,
};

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

type ClassFormModalProps = {
  open: boolean;
  onClose: () => void;
  classDoc: ClassDoc | null;
};

// The outer component only decides "show or don't show".
// While closed it renders nothing, so the form below is removed from the page.
// Each time it opens, ClassForm is created fresh, so its state starts clean.
export default function ClassFormModal({ open, onClose, classDoc }: ClassFormModalProps) {
  if (!open) return null;
  return <ClassForm onClose={onClose} classDoc={classDoc} />;
}

function ClassForm({
  onClose,
  classDoc,
}: {
  onClose: () => void;
  classDoc: ClassDoc | null;
}) {
  const { toast } = useToast();
  const { profile: adminProfile } = useAdminProfile();
  const [form, setForm] = useState<ClassFormState>(() =>
    classDoc ? formFromClass(classDoc) : emptyForm
  );
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!form.name.trim() || form.fee === '' || form.fee == null) {
      toast('Please fill name and fee', 'amber');
      return;
    }
    setSaving(true);
    try {
      const data: ClassInput = {
        name: form.name.trim(),
        day: form.day,
        time: form.time,
        duration: parseInt(String(form.duration), 10) || 90,
        fee: parseInt(String(form.fee), 10) || 0,
        venue: form.venue.trim(),
        max: parseInt(String(form.max), 10) || 30,
      };
      if (classDoc) {
        await updateClass(classDoc.id, data);
        toast('Class updated!');
      } else {
        await addClass(data);
        toast('Class created!');
      }
      onClose();
    } catch {
      toast('Something went wrong saving the class', 'red');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={classDoc ? 'Edit class' : 'New class'} icon="📚">
      <div className="form-group pt-1">
        <label>Class / subject name</label>
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="A/L Physics – Batch B"
        />
      </div>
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
      <div className="form-group pt-1">
        <label>Venue</label>
        <input
          value={form.venue}
          onChange={(e) => setForm({ ...form, venue: e.target.value })}
                    placeholder="Room 1"
          list="venue-options"
        />
        <datalist id="venue-options">
          {(adminProfile?.places || []).map((place) => (
            <option key={place.id} value={place.name} />
          ))}
        </datalist>
      </div>
      <div className="form-group pt-1">
        <label>Max students</label>
        <input
          type="number"
          value={form.max}
          onChange={(e) => setForm({ ...form, max: e.target.value })}
        />
      </div>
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