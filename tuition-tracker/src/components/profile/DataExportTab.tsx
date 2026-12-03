'use client';

import { useEffect, useState } from 'react';
import {
  EXPORT_COLLECTIONS,
  countCollections,
  exportAllData,
  downloadJson,
  deleteAllData,
  formatBytes,
  type CollectionCounts,
} from '../../lib/dataApi';

interface DataExportTabProps {
  toast: (text: string, kind?: 'red') => void;
}

export default function DataExportTab({ toast }: DataExportTabProps) {
  const [counts, setCounts] = useState<CollectionCounts | null>(null);
  const [countErr, setCountErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastSize, setLastSize] = useState<number | null>(null);

  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  async function refreshCounts() {
    try {
      setCounts(await countCollections());
      setCountErr(false);
    } catch {
      setCountErr(true);
    }
  }

  useEffect(() => {
    refreshCounts();
  }, []);

  async function doExport() {
    setBusy(true);
    try {
      const { json, bytes } = await exportAllData();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadJson(json, `tuition-tracker-export-${stamp}.json`);
      setLastSize(bytes);
      toast('Export downloaded');
    } catch {
      toast('Export failed', 'red');
    } finally {
      setBusy(false);
    }
  }

  async function doDelete() {
    if (confirmText !== 'DELETE') return;
    setDeleting(true);
    try {
      await deleteAllData();
      setConfirmText('');
      toast('All data deleted', 'red');
      refreshCounts();
    } catch {
      toast('Could not delete everything — some data may remain', 'red');
      refreshCounts();
    } finally {
      setDeleting(false);
    }
  }

  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="card">
        <div className="text-sm font-semibold text-white">Your data</div>
        <div className="text-sm text-muted mt-1 mb-3">
          Everything TuitionTracker holds for you{lastSize ? ` — ${formatBytes(lastSize)} in the last export` : ''}.
          It is stored in your Firebase project.
        </div>

        {countErr && (
          <div className="text-sm text-red mb-3">Could not load counts. Check that the latest firestore.rules are published.</div>
        )}

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 mb-4">
          {EXPORT_COLLECTIONS.map((c) => (
            <li key={c.id} className="flex justify-between py-1.5 border-b border-border text-sm">
              <span className="text-muted">{c.label}</span>
              <span className="text-white font-semibold">{counts ? counts[c.id] : '…'}</span>
            </li>
          ))}
        </ul>

        <button className="btn btn-primary" onClick={doExport} disabled={busy}>
          {busy ? 'Preparing export…' : 'Export as JSON'}
        </button>
        {total !== null && <span className="text-sm text-muted ml-3">{total} records in total</span>}
        <div className="text-[13px] text-muted mt-2">
          The file contains personal details of your students (including NIC numbers). Store it somewhere safe.
        </div>
      </div>

      {/* <div className="card !border-red/30">
        <div className="text-sm font-semibold text-red">Danger zone delete all data</div>
        <div className="text-sm text-muted mt-1 mb-3">
          Permanently removes all students, classes, schedules, attendance, fees, exams, notifications, settings and student passwords.
          Your admin account, profile and the activity log are kept (the deletion itself is logged). Student sign-ins stop
          working until you add students again. <b className="text-white">Export first</b> — this cannot be undone.
        </div>
        <div className="form-group mb-3 max-w-xs">
          <label>Type DELETE to confirm</label>
          <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
        </div>
        <button className="btn btn-danger" disabled={confirmText !== 'DOOMSDAY' || deleting} onClick={doDelete}>
          {deleting ? 'Deleting…' : 'Delete all data'}
        </button>
      </div> */}
    </div>
  );
}
