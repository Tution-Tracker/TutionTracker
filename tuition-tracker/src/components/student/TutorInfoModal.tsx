'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Modal from '@/components/Modal';
import { fetchTutorInfo } from '@/lib/studentApi';
import type { TutorInfo } from '@/types';

// WhatsApp wants the number in international form. Sri Lankan numbers are
// usually saved as 07X XXX XXXX, so a leading 0 becomes 94.
function waLink(phone: string | null | undefined): string | null {
  const raw = String(phone || '').trim();
  let digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (raw.startsWith('+')) {
    /* already international */
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = '94' + digits.slice(1);
  }
  return `https://wa.me/${digits}`;
}

const mapsLink = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

function Row({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-border/60 last:border-none">
      <div className="w-8 h-8 rounded-lg bg-accent/10 text-accent2 flex items-center justify-center shrink-0">
        <i className={`ti ${icon}`} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted">{label}</div>
        <div className="text-sm text-foreground break-words">{children}</div>
      </div>
    </div>
  );
}

export default function TutorInfoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tutor, setTutor] = useState<TutorInfo | null | undefined>(undefined); // undefined = loading, null = nothing saved
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError('');
    setTutor(undefined);
    fetchTutorInfo()
      .then((t) => !cancelled && setTutor(t))
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Could not load tutor details.');
        setTutor(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const wa = tutor ? waLink(tutor.phone) : null;

  return (
    <Modal open={open} onClose={onClose} title="Your tutor" icon={<i className="ti ti-address-book" />} width="max-w-[480px]">
      {tutor === undefined ? (
        <div className="text-sm text-muted py-6 text-center">Loading…</div>
      ) : error ? (
        <div className="text-sm text-red py-4">{error}</div>
      ) : !tutor ? (
        <div className="text-sm text-muted py-6 text-center">Your tutor hasn&apos;t added contact details yet.</div>
      ) : (
        <div>
          <Row icon="ti-user" label="Full name">
            <span className="font-semibold">{tutor.name || '—'}</span>
            {tutor.title && <span className="text-muted"> · {tutor.title}</span>}
          </Row>
          <Row icon="ti-brand-whatsapp" label="WhatsApp">
            {tutor.phone ? (
              <span className="flex items-center gap-2 flex-wrap">
                {tutor.phone}
                {wa && (
                  <a
                    href={wa}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-success text-xs px-2 py-1"
                  >
                    <i className="ti ti-brand-whatsapp" /> Chat
                  </a>
                )}
              </span>
            ) : (
              '—'
            )}
          </Row>
          <Row icon="ti-mail" label="Email">
            {tutor.email ? (
              <a href={`mailto:${tutor.email}`} className="text-accent2 hover:underline">
                {tutor.email}
              </a>
            ) : (
              '—'
            )}
          </Row>
          <Row icon="ti-map-pin" label="Address">
            {tutor.address ? (
              <a href={mapsLink(tutor.address)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {tutor.address}
              </a>
            ) : (
              '—'
            )}
          </Row>

          <div className="mt-4">
            <div className="text-[13px] font-semibold text-foreground mb-2 flex items-center gap-1.5">
              <i className="ti ti-building" /> Class places
            </div>
            {tutor.places.length === 0 ? (
              <div className="text-sm text-muted">No class places added yet.</div>
            ) : (
              <div className="flex flex-col gap-2">
                {tutor.places.map((p, i) => (
                  <div key={p.id || i} className="bg-background border border-border rounded-lg px-3 py-2.5">
                    <div className="text-sm font-semibold text-foreground">{p.name}</div>
                    {p.address && (
                      <a
                        href={mapsLink(`${p.name} ${p.address}`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[13px] text-muted hover:underline block mt-0.5"
                      >
                        <i className="ti ti-map-pin" /> {p.address}
                      </a>
                    )}
                    {p.notes && <div className="text-[13px] text-muted mt-0.5">{p.notes}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <div className="flex justify-end mt-5">
        <button className="btn btn-outline" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
