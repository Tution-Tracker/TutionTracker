'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MONTHS, parseLocalDate } from '@/lib/dateUtils';
import type { ExamTypeInfo, StudentExam } from '@/types';

// One chart per exam type (MCQ / Essay / Structured).
//  - Vertical axis = raw marks (not %). Its labels are 0 and every "out of"
//    value that exists (e.g. 40 and 50), so exams marked out of different
//    totals each get their own line against the same scale.
//  - NOTHING is drawn along the horizontal axis (no dates, no labels). Exams
//    are simply spaced out in date order.
//  - Every exam is a dot. Tap/click a dot to see how many marks the student
//    got out of the total, plus the exam name and date.

const W = 360;
const H = 190;
const PAD = { l: 38, r: 16, t: 16, b: 16 };
const EXTRA_COLORS = ['#0ea5e9', '#e11d48', '#a855f7', '#14b8a6', '#f97316'];

interface Group {
  max: number;
  color: string;
  points: StudentExam[];
}

interface Selection {
  groupMax: number;
  idx: number;
}

const fmtLongDate = (ds: string) => {
  const d = parseLocalDate(ds);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

interface ExamTypeChartProps {
  type: ExamTypeInfo;
  exams: StudentExam[];
}

export default function ExamTypeChart({ type, exams }: ExamTypeChartProps) {
  const [selected, setSelected] = useState<Selection | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Lines: one per distinct "out of" value, smallest first.
  const { groups, dateIndex, top } = useMemo(() => {
    const byMax = new Map<number, StudentExam[]>();
    exams.forEach((e) => {
      const list = byMax.get(e.maxMarks) ?? [];
      list.push(e);
      byMax.set(e.maxMarks, list);
    });
    const maxes = [...byMax.keys()].sort((a, b) => a - b);
    const colors = [type.color, ...EXTRA_COLORS];
    const groups: Group[] = maxes.map((m, i) => ({
      max: m,
      color: colors[i % colors.length],
      points: (byMax.get(m) ?? []).slice().sort((a, b) => a.date.localeCompare(b.date)),
    }));
    const dates = [...new Set(exams.map((e) => e.date))].sort();
    const dateIndex = new Map<string, number>(dates.map((d, i) => [d, i]));
    return { groups, dateIndex, top: maxes.length ? maxes[maxes.length - 1] : 0 };
  }, [exams, type.color]);

  // Close the popup on outside click / Escape.
  useEffect(() => {
    if (!selected) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setSelected(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [selected]);

  if (!exams.length) {
    return (
      <div className="flex items-center justify-center h-[150px] text-muted text-sm text-center">
        No {type.label} marks yet
      </div>
    );
  }

  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;
  const n = dateIndex.size;
  const xAt = (date: string) => PAD.l + (n > 1 ? ((dateIndex.get(date) ?? 0) * innerW) / (n - 1) : innerW / 2);
  const yAt = (v: number) => PAD.t + innerH - (Math.max(0, Math.min(top, v)) / top) * innerH;

  const ticks = [0, ...groups.map((g) => g.max)];
  const sel = selected ? groups.find((g) => g.max === selected.groupMax)?.points[selected.idx] : null;
  const selGroup = selected ? groups.find((g) => g.max === selected.groupMax) : null;

  // Popup position as a % of the chart box, clamped so it never overflows.
  let popStyle: CSSProperties | undefined;
  if (sel) {
    const px = (xAt(sel.date) / W) * 100;
    const py = (yAt(sel.mark) / H) * 100;
    popStyle = {
      left: `${Math.min(80, Math.max(20, px))}%`,
      top: `${py}%`,
      transform: py > 45 ? 'translate(-50%, calc(-100% - 14px))' : 'translate(-50%, 14px)',
    };
  }

  return (
    <div>
      <div ref={wrapRef} className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block overflow-visible"
          role="group"
          aria-label={`${type.label} marks chart`}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={yAt(v)}
                y2={yAt(v)}
                style={{ stroke: 'var(--border)' }}
                strokeWidth="1"
                strokeDasharray={v === 0 ? undefined : '3 4'}
              />
              <text
                x={PAD.l - 7}
                y={yAt(v) + 4}
                fontSize="12"
                textAnchor="end"
                style={{ fill: 'var(--muted-foreground)' }}
              >
                {v}
              </text>
            </g>
          ))}

          {groups.map((g) => (
            <g key={g.max}>
              {g.points.length > 1 && (
                <path
                  d={g.points
                    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(p.date).toFixed(1)},${yAt(p.mark).toFixed(1)}`)
                    .join(' ')}
                  fill="none"
                  stroke={g.color}
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {g.points.map((p, i) => {
                const isSel = selected && selected.groupMax === g.max && selected.idx === i;
                const open = () => setSelected(isSel ? null : { groupMax: g.max, idx: i });
                return (
                  <g
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${p.name}: ${p.mark} out of ${p.maxMarks}, ${fmtLongDate(p.date)}`}
                    onClick={open}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())}
                    style={{ cursor: 'pointer', outline: 'none' }}
                  >
                    {/* big invisible hit area for fingers */}
                    <circle cx={xAt(p.date)} cy={yAt(p.mark)} r="15" fill="transparent" />
                    {isSel && (
                      <circle cx={xAt(p.date)} cy={yAt(p.mark)} r="9" fill={g.color} opacity="0.18" />
                    )}
                    <circle
                      cx={xAt(p.date)}
                      cy={yAt(p.mark)}
                      r={isSel ? 6 : 4.5}
                      fill={g.color}
                      style={{ stroke: 'var(--card)' }}
                      strokeWidth="2"
                    />
                  </g>
                );
              })}
            </g>
          ))}
        </svg>

        {sel && (
          <div
            className="absolute z-10 w-[170px] bg-card border border-border rounded-xl px-3 py-2.5 shadow-lg pointer-events-none"
            style={popStyle}
            role="status"
          >
            <div className="text-[13px] text-muted truncate">{sel.name}</div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-xl font-bold" style={{ color: selGroup?.color }}>
                {sel.mark}
              </span>
              <span className="text-sm text-muted">/ {sel.maxMarks} marks</span>
            </div>
            <div className="text-[13px] text-muted mt-0.5">
              <i className="ti ti-calendar" /> {fmtLongDate(sel.date)}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
        {groups.map((g) => (
          <span key={g.max} className="inline-flex items-center gap-1.5 text-[13px] text-muted">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: g.color }} />
            Out of {g.max}
          </span>
        ))}
      </div>
    </div>
  );
}
