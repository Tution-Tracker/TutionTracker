'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { subscribeClasses, subscribeAllSchedules } from '@/lib/classesApi';
import { subscribeStudents } from '@/lib/studentsApi';
import { subscribeFees, feeStatus, ensureFeesForMonth } from '@/lib/feesApi';
import { localISO, todayStr, localMonthStr, getAllClassesOnDate } from '@/lib/dateUtils';

interface ClassItem {
  id: string;
  name: string;
  time?: string;
  duration?: number;
  venue?: string;
  [key: string]: any;
}

interface Student {
  id: string;
  name: string;
  [key: string]: any;
}

interface Fee {
  id: string;
  studentId: string;
  classId: string;
  amount: number;
  paid: number;
  month: string;
  [key: string]: any;
}

const quickLinks = [
  {
    label: 'Classes',
    href: '/dashboard/classes',
    tile: 'bg-emerald-100 text-emerald-700',
    icon: (<><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5v-15Z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5v-15Z" /></>),
  },
  {
    label: 'Calendar',
    href: '/dashboard/calendar',
    tile: 'bg-blue-100 text-blue-700',
    icon: (<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></>),
  },
  {
    label: 'Students',
    href: '/dashboard/students',
    tile: 'bg-amber-100 text-amber-700',
    icon: (<><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><path d="M16 5.3a3 3 0 0 1 0 5.4M17.5 14a5.5 5.5 0 0 1 3 5" /></>),
  },
  {
    label: 'Attendance',
    href: '/dashboard/attendance',
    tile: 'bg-teal-100 text-teal-700',
    icon: (<><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 13l2 2 4-4" /></>),
  },
  {
    label: 'Exams',
    href: '/dashboard/exams',
    tile: 'bg-rose-100 text-rose-700',
    icon: (<><path d="M6 3h9l4 4v14H6V3Z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>),
  },
  {
    label: 'Fees',
    href: '/dashboard/fees',
    tile: 'bg-violet-100 text-violet-700',
    icon: (<><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10.5h18M7 15h3" /></>),
  },
];

export default function DashboardPage() {
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [schedules, setSchedules] = useState<Record<string, any>>({});
  const [fees, setFees] = useState<Fee[]>([]);
  const [heroImageIndex, setHeroImageIndex] = useState(0);
  const [activeOverviewCard, setActiveOverviewCard] = useState<number | null>(null);
  const router = useRouter();
  const [selectedScheduleDate, setSelectedScheduleDate] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const autoRanRef = useRef(false);

  const heroImages = [
    'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1800&q=85',
    'https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?auto=format&fit=crop&w=1800&q=85',
    'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1800&q=85',
    'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1800&q=85',
  ];

  useEffect(() => {
    const imageTimer = window.setInterval(() => {
      setHeroImageIndex((current) => (current + 1) % heroImages.length);
    }, 7000);
    return () => window.clearInterval(imageTimer);
  }, []);

  useEffect(() => {
    const u1 = subscribeClasses(setClasses);
    const u2 = subscribeStudents(setStudents);
    const u3 = subscribeAllSchedules(setSchedules);
    const u4 = subscribeFees(setFees);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, []);

  // Create this month's missing fee records automatically once data has
  // loaded (same call the Fees page makes — only ever creates what's
  // missing, skips archived classes and fee-exempt students).
  useEffect(() => {
    if (autoRanRef.current) return;
    if (!classes.length || !students.length) return;
    autoRanRef.current = true;
    ensureFeesForMonth(localMonthStr(new Date()), classes, students, fees).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes, students]);

  const today = new Date();
  const todayClasses = useMemo(
    () => getAllClassesOnDate(classes, schedules, todayStr()),
    [classes, schedules]
  );

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    return [
      ...Array.from({ length: mondayOffset }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) => new Date(year, month, index + 1)),
    ];
  }, [calendarMonth]);

  const selectedDateClasses = useMemo(
    () => selectedScheduleDate ? getAllClassesOnDate(classes, schedules, selectedScheduleDate) : [],
    [classes, schedules, selectedScheduleDate]
  );

  const changeCalendarMonth = (amount: number) => {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  const formatClassEndTime = (time?: string, duration = 90) => {
    if (!time) return '';
    const match = time.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return '';
    const end = new Date();
    end.setHours(Number(match[1]), Number(match[2]) + duration, 0, 0);
    return end.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const overdue = useMemo(() => fees.filter((f) => feeStatus(f) !== 'paid'), [fees]);
  const totalOutstanding = overdue.reduce((a, f) => a + (f.amount - f.paid), 0);
  const curMonth = localMonthStr(today);
  const curFees = useMemo(() => fees.filter((f) => f.month === curMonth), [fees, curMonth]);
  const curCollected = curFees.reduce((a, f) => a + f.paid, 0);
  const curExpected = curFees.reduce((a, f) => a + f.amount, 0);
  const curPct = curExpected ? Math.round((curCollected / curExpected) * 100) : 0;
  const studentName = (id: string) => students.find((s) => s.id === id)?.name || 'Unknown';
  const className = (id: string) => classes.find((c) => c.id === id)?.name || 'Unknown';

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#dceaff] via-[#e9e7ff] to-[#dff3ff] px-3 py-5 text-slate-800 sm:px-5 lg:px-7">
      {/* Soft decorative background */}
      <div className="pointer-events-none absolute inset-0 opacity-45">
        <div className="absolute -left-28 top-28 h-80 w-80 rounded-full bg-violet-400/35 blur-[100px]" />
        <div className="absolute -right-24 top-[30rem] h-96 w-96 rounded-full bg-cyan-400/30 blur-[110px]" />
      </div>

      <div className="relative mx-auto max-w-[1500px]">
        {/* Hero banner */}
        <section
          className="relative mb-6 min-h-[245px] overflow-hidden rounded-[26px] border border-slate-200/70 bg-cover bg-center shadow-[0_18px_45px_rgba(15,23,42,0.16)] sm:min-h-[275px]"
          style={{
            backgroundImage:
              `linear-gradient(90deg, rgba(8,18,36,.82) 0%, rgba(8,18,36,.60) 52%, rgba(8,18,36,.18) 100%), url('${heroImages[heroImageIndex]}')`,
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-[#081224]/55 via-transparent to-white/[0.03]" />
          <div className="relative flex min-h-[230px] flex-col justify-between gap-8 p-6 sm:min-h-[260px] sm:p-9">
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100 backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_#34d399]" />
                Learning management
              </div>
              <div className="hidden rounded-2xl border border-white/15 bg-black/20 px-4 py-2 text-right backdrop-blur-md sm:block">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] !text-white/55">Today</div>
                <div className="mt-0.5 text-sm font-semibold !text-white">
                  {today.toLocaleDateString('en-LK', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </div>
              </div>
            </div>

            <div className="max-w-2xl">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200/90">
                Your class overview
              </p>
              <h1 className="text-3xl font-extrabold tracking-tight !text-white drop-shadow sm:text-4xl lg:text-[44px]">
                Dashboard<span className="text-cyan-300">.</span>
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-white/90 drop-shadow sm:text-base">
                A clear view of your classes, students and monthly fee performance — all in one place.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-xs !text-white/75 sm:hidden">
                <span className="rounded-full border border-white/15 bg-black/20 px-3 py-1.5 backdrop-blur">
                  {today.toLocaleDateString('en-LK', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </span>
              </div>
            </div>
          </div>
          <div className="absolute -bottom-16 right-10 hidden h-48 w-48 rounded-full border border-white/10 bg-white/[0.04] blur-[1px] lg:block" />
          <div className="absolute -bottom-24 right-28 hidden h-48 w-48 rounded-full border border-white/10 lg:block" />
        </section>

        {/* Quick links */}
        <section className="mb-6 rounded-[26px] border border-slate-200/70 bg-white/90 p-4 shadow-[0_12px_32px_rgba(15,23,42,0.08)] sm:p-6">
          <h2 className="mb-4 text-lg font-bold text-slate-900">Quick links</h2>
          <style>{`
            @keyframes quick-links-scroll {
              from { transform: translateX(0); }
              to { transform: translateX(-50%); }
            }
            .quick-links-track { animation: quick-links-scroll 30s linear infinite; }
            .quick-links-marquee:hover .quick-links-track { animation-play-state: paused; }
            @media (prefers-reduced-motion: reduce) {
              .quick-links-track { animation: none; }
              .quick-links-marquee { overflow-x: auto; }
            }
          `}</style>
          <div
            className="quick-links-marquee overflow-hidden"
            style={{
              WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent)',
              maskImage: 'linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent)',
            }}
          >
            <div className="quick-links-track flex w-max">
              {[...quickLinks, ...quickLinks, ...quickLinks, ...quickLinks].map((q, index) => (
                <div key={`${q.href}-${index}`} className="w-40 shrink-0 pr-3 sm:w-44">
                  <Link
                    href={q.href}
                    tabIndex={index < quickLinks.length ? 0 : -1}
                    aria-hidden={index < quickLinks.length ? undefined : true}
                    className="group flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-3 py-5 transition hover:border-slate-300 hover:bg-white hover:shadow-md"
                  >
                    <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${q.tile}`}>
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {q.icon}
                      </svg>
                    </span>
                    <span className="text-sm font-medium text-slate-800">{q.label}</span>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Overview cards */}
        <section className="mb-6">
          <style>{`
            @keyframes overview-card-pack-motion {
              0% { transform: perspective(1100px) translateZ(0) rotateY(0deg) translateX(0); }
              25% { transform: perspective(1100px) translateZ(34px) rotateY(9deg) translateX(10px); }
              50% { transform: perspective(1100px) translateZ(48px) rotateY(-9deg) translateX(-10px); }
              75% { transform: perspective(1100px) translateZ(22px) rotateY(5deg) translateX(5px); }
              100% { transform: perspective(1100px) translateZ(0) rotateY(0deg) translateX(0); }
            }
            @keyframes overview-card-selected-sequence {
              0% { transform: perspective(1100px) translateZ(0) rotateY(0deg) translateX(0) scale(1); }
              18% { transform: perspective(1100px) translateZ(34px) rotateY(9deg) translateX(10px) scale(1); }
              36% { transform: perspective(1100px) translateZ(48px) rotateY(-9deg) translateX(-10px) scale(1); }
              52% { transform: perspective(1100px) translateZ(0) rotateY(0deg) translateX(0) scale(1); }
              78% { transform: perspective(1100px) translateZ(90px) scale(1.12); }
              100% { transform: perspective(1100px) translateZ(150px) scale(1.16); }
            }
            .overview-card-pack-motion { animation: overview-card-pack-motion 700ms cubic-bezier(.2,.8,.2,1) both; transform-style: preserve-3d; }
            .overview-card-open { animation: overview-card-selected-sequence 1250ms cubic-bezier(.2,.8,.2,1) both; transform-style: preserve-3d; position: relative; z-index: 10; }
            @media (prefers-reduced-motion: reduce) {
              .overview-card-pack-motion, .overview-card-open { animation: none; }
            }
          `}</style>
          <div className="mb-3 flex items-end justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-700">At a glance</p>
              <h2 className="mt-1 text-lg font-bold text-slate-900">Your overview</h2>
            </div>
            <span className="text-xs font-medium text-slate-500">Live dashboard</span>
          </div>

          <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-4">
            <Link href="/dashboard/classes" className={`block group relative overflow-hidden rounded-2xl border border-indigo-200 bg-gradient-to-br from-[#f0edff] to-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition duration-300 hover:-translate-y-1 hover:border-indigo-300/35 ${activeOverviewCard === 0 ? "overview-card-open" : activeOverviewCard !== null ? "overview-card-pack-motion" : ""}`} onClick={(event) => {
                event.preventDefault();
                if (activeOverviewCard !== null) return;
                setActiveOverviewCard(0);
                window.setTimeout(() => router.push('/dashboard/classes'), 1350);
              }}>
              <div className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-indigo-100/80 blur-2xl transition group-hover:bg-indigo-200/70" />
              <div className="relative flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Classes</p>
                  <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">{classes.length}</p>
                  <p className="mt-1 text-xs font-medium text-slate-500">{todayClasses.length} scheduled today</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-indigo-100 bg-indigo-50 text-indigo-600"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5v-15Z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5v-15Z" /></svg></div>
              </div>
            </Link>

            <Link href="/dashboard/students" className={`block group relative overflow-hidden rounded-2xl border border-sky-200 bg-gradient-to-br from-[#e8f6ff] to-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition duration-300 hover:-translate-y-1 hover:border-cyan-300/35 ${activeOverviewCard === 1 ? "overview-card-open" : activeOverviewCard !== null ? "overview-card-pack-motion" : ""}`} onClick={(event) => {
                event.preventDefault();
                if (activeOverviewCard !== null) return;
                setActiveOverviewCard(1);
                window.setTimeout(() => router.push('/dashboard/students'), 1350);
              }}>
              <div className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-sky-100/80 blur-2xl" />
              <div className="relative flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Students</p>
                  <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">{students.length}</p>
                  <p className="mt-1 text-xs font-medium text-slate-500">Registered learners</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-100 bg-sky-50 text-sky-600"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><path d="M16 5.3a3 3 0 0 1 0 5.4M17.5 14a5.5 5.5 0 0 1 3 5" /></svg></div>
              </div>
            </Link>

            <Link href="/dashboard/fees" className={`block group relative overflow-hidden rounded-2xl border border-rose-200 bg-gradient-to-br from-[#fff0f2] to-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition duration-300 hover:-translate-y-1 hover:border-rose-300/35 ${activeOverviewCard === 2 ? "overview-card-open" : activeOverviewCard !== null ? "overview-card-pack-motion" : ""}`} onClick={(event) => {
                event.preventDefault();
                if (activeOverviewCard !== null) return;
                setActiveOverviewCard(2);
                window.setTimeout(() => router.push('/dashboard/fees'), 1350);
              }}>
              <div className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-rose-100/80 blur-2xl" />
              <div className="relative flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Outstanding</p>
                  <p className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">LKR {totalOutstanding.toLocaleString()}</p>
                  <p className="mt-1 text-xs font-medium text-slate-500">{overdue.length} unpaid records</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-100 bg-rose-50 text-rose-600"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10.5h18M7 15h3" /></svg></div>
              </div>
            </Link>

            <Link href="/dashboard/fees" className={`block group relative overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-[#e6fbf3] to-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition duration-300 hover:-translate-y-1 hover:border-emerald-300/35 ${activeOverviewCard === 3 ? "overview-card-open" : activeOverviewCard !== null ? "overview-card-pack-motion" : ""}`} onClick={(event) => {
                event.preventDefault();
                if (activeOverviewCard !== null) return;
                setActiveOverviewCard(3);
                window.setTimeout(() => router.push('/dashboard/fees'), 1350);
              }}>
              <div className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-emerald-100/80 blur-2xl" />
              <div className="relative flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Collected this month</p>
                  <p className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">LKR {curCollected.toLocaleString()}</p>
                  <p className="mt-1 text-xs font-medium text-slate-500">of {curExpected.toLocaleString()} · {curPct}%</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50 text-emerald-600"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg></div>
              </div>
            </Link>
          </div>
        </section>

        {/* Classes and weekly schedule */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-[0.9fr_1.1fr]">
          <div className="overflow-hidden rounded-2xl border border-sky-200/80 bg-gradient-to-br from-[#eaf6ff] via-[#f4f9ff] to-[#e7f1ff] p-4 shadow-[0_12px_32px_rgba(53,96,160,0.10)] sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-700">Stay on track</p>
                <h2 className="mt-1 text-base font-bold text-slate-900">Today&apos;s sessions</h2>
              </div>
              <span className="rounded-xl border border-cyan-300/15 bg-cyan-300/10 px-3 py-1.5 text-xs font-semibold text-cyan-200">
                {todayClasses.length} classes
              </span>
            </div>
            {todayClasses.length === 0 ? (
              <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed border-sky-200 bg-white/65 px-4 text-center">
                <span className="text-3xl">☀️</span>
                <p className="mt-2 text-sm font-semibold text-slate-800">No sessions today</p>
                <p className="mt-1 text-xs text-slate-500">Your schedule is clear for now.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {todayClasses.map((c) => (
                <Link
                  key={c.id}
                  href={`/dashboard/classes/${c.id}`}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-white/80 px-3.5 py-3 transition hover:border-sky-300 hover:bg-white"
                >
                  <div>
                    <div className="truncate text-sm font-semibold text-slate-900">{c.name}</div>
                    <div className="mt-1 truncate text-xs font-medium text-slate-600">
                      🕐 {c.time} · {c.duration || 90} min · {c.venue || '—'}
                    </div>
                  </div>
                  <span className="text-lg font-semibold text-sky-700 transition group-hover:translate-x-1">→</span>
                </Link>
              ))}
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-[26px] border border-slate-200/80 bg-white/90 p-3 shadow-[0_12px_32px_rgba(15,23,42,0.08)] sm:p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-violet-700">Plan ahead</p>
                <h2 className="mt-1 text-base font-bold text-slate-900">This week&apos;s schedule</h2>
              </div>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                Live timetable
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start">
            <div className="w-full max-w-[420px] rounded-[18px] border border-slate-100 bg-[#fbfcfc] p-1 shadow-sm sm:p-1.5">
              <div className="mb-1 flex items-center justify-between px-1">
                <h3 className="text-base font-semibold text-slate-800">
                  {calendarMonth.toLocaleDateString('en-LK', { month: 'long', year: 'numeric' })}
                </h3>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => changeCalendarMonth(-1)} aria-label="Previous month"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">‹</button>
                  <button type="button" onClick={() => changeCalendarMonth(1)} aria-label="Next month"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">›</button>
                </div>
              </div>

              <div className="mb-0.5 grid grid-cols-7 gap-0.5 text-center">
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((day) => (
                  <div key={day} className="py-1 text-[10px] font-semibold text-slate-500 sm:text-xs">{day}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-0.5">
                {calendarDays.map((date, index) => {
                  if (!date) return <div key={`empty-${index}`} aria-hidden="true" />;
                  const dateStr = localISO(date);
                  const dayClasses = getAllClassesOnDate(classes, schedules, dateStr);
                  const isSelected = selectedScheduleDate !== null && dateStr === selectedScheduleDate;
                  const isTodayDate = dateStr === todayStr();
                  return (
                    <button key={dateStr} type="button"
                      onClick={() => setSelectedScheduleDate((current) => current === dateStr ? null : dateStr)}
                      aria-pressed={isSelected}
                      aria-label={`${date.toLocaleDateString('en-LK', { dateStyle: 'full' })}, ${dayClasses.length} classes`}
                      className={`relative flex min-h-[24px] flex-col items-center justify-center rounded-md border text-[10px] transition sm:min-h-[27px] sm:text-[11px] ${
                        isSelected ? 'border-teal-700 bg-teal-700 font-semibold text-white shadow-sm'
                          : isTodayDate ? 'border-teal-700 bg-white font-semibold text-teal-800'
                          : 'border-transparent bg-transparent text-slate-800 hover:border-slate-200 hover:bg-slate-50'
                      }`}>
                      <span>{date.getDate()}</span>
                      {dayClasses.length > 0 && (
                        <span className="mt-0.5 flex h-1 items-center justify-center gap-0.5">
                          {dayClasses.slice(0, 3).map((c: ClassItem, index: number) => (
                            <span key={c.id || index} className={`h-1 w-1 rounded-full ${
                              isSelected ? 'bg-white' : ['bg-teal-600', 'bg-amber-500', 'bg-rose-500'][index % 3]
                            }`} />
                          ))}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedScheduleDate && (
            <div className="mt-0 min-w-0 rounded-[18px] border border-slate-100 bg-white p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {new Date(`${selectedScheduleDate}T00:00:00`).toLocaleDateString('en-LK', {
                      weekday: 'short', day: 'numeric', month: 'short'
                    })}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedScheduleDate} · {selectedDateClasses.length} {selectedDateClasses.length === 1 ? 'lesson' : 'lessons'}
                  </p>
                </div>
                <span className="text-xs font-semibold text-teal-700">Timetable</span>
              </div>

              {selectedDateClasses.length === 0 ? (
                <div className="flex min-h-24 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center">
                  <p className="text-sm font-medium text-slate-600">No classes scheduled</p>
                  <p className="mt-1 text-xs text-slate-400">Select another date to view its timetable.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {selectedDateClasses.map((c: ClassItem, index: number) => {
                    const endTime = formatClassEndTime(c.time, c.duration || 90);
                    const accents = [
                      'border-l-blue-400 bg-blue-50/80',
                      'border-l-teal-500 bg-teal-50/80',
                      'border-l-amber-500 bg-amber-50/80',
                      'border-l-rose-400 bg-rose-50/80'
                    ];
                    return (
                      <Link key={c.id} href={`/dashboard/classes/${c.id}`}
                        className={`flex items-center gap-3 rounded-2xl border border-slate-100 border-l-[3px] px-3 py-3 transition hover:brightness-[0.98] ${accents[index % accents.length]}`}>
                        <div className="min-w-[58px] text-[11px] leading-5 text-slate-600">
                          <div className="font-semibold text-slate-800">{c.time || 'Time TBA'}</div>
                          {endTime && <div>{endTime}</div>}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-slate-800">{c.name}</div>
                          <div className="mt-1 truncate text-xs text-slate-500">
                            {c.venue || 'Venue not set'}{c.duration ? ` · ${c.duration} min` : ''}
                          </div>
                        </div>
                        <span className="text-slate-400">›</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
            )}
            </div>
          </div>
        </section>

        {/* Fee overview */}
        <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-rose-200/80 bg-gradient-to-br from-[#fff0f2] via-[#fff7f7] to-[#ffe9ed] p-4 shadow-[0_12px_32px_rgba(170,65,95,0.09)] sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-rose-700">Needs attention</p>
                <h2 className="mt-1 text-base font-bold text-slate-900">Overdue fees</h2>
              </div>
              <Link href="/dashboard/fees" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-300/15">
                View all →
              </Link>
            </div>
            {overdue.length === 0 ? (
              <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center">
                <span className="text-3xl">🎉</span>
                <p className="mt-2 text-sm font-semibold text-slate-800">All caught up!</p>
                <p className="mt-1 text-xs text-slate-600">There are no unpaid fee records.</p>
              </div>
            ) : overdue.length < 4 ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      <th className="px-2 py-3 font-semibold">Student</th>
                      <th className="px-2 py-3 font-semibold">Class</th>
                      <th className="px-2 py-3 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdue.slice(0, 6).map((f) => (
                      <tr key={f.id} className="border-b border-rose-100 last:border-0 hover:bg-white/45 transition-colors">
                        <td className="px-3 py-3 text-sm font-bold text-indigo-700">{studentName(f.studentId)}</td>
                        <td className="px-3 py-3 text-xs font-medium text-slate-600">{className(f.classId).split('–')[0]}</td>
                        <td className="px-3 py-3 text-right text-sm font-bold text-rose-700">
                          LKR {(f.amount - f.paid).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div>
                <style>{`
                  @keyframes overdue-scroll-up {
                    from { transform: translateY(0); }
                    to { transform: translateY(-50%); }
                  }
                  .overdue-track { animation: overdue-scroll-up 18s linear infinite; }
                  .overdue-marquee:hover .overdue-track { animation-play-state: paused; }
                  @media (prefers-reduced-motion: reduce) {
                    .overdue-track { animation: none; }
                    .overdue-marquee { overflow-y: auto; }
                  }
                `}</style>
                <table className="w-full table-fixed border-collapse text-left">
                  <colgroup>
                    <col style={{ width: '38%' }} />
                    <col style={{ width: '37%' }} />
                    <col style={{ width: '25%' }} />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      <th className="px-2 py-3 font-semibold">Student</th>
                      <th className="px-2 py-3 font-semibold">Class</th>
                      <th className="px-2 py-3 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                </table>
                <div className="overdue-marquee h-40 overflow-hidden">
                  <div
                    className="overdue-track"
                    style={{ animationDuration: `${Math.min(overdue.length, 6) * 3}s` }}
                  >
                    <table className="w-full table-fixed border-collapse text-left">
                      <colgroup>
                        <col style={{ width: '38%' }} />
                        <col style={{ width: '37%' }} />
                        <col style={{ width: '25%' }} />
                      </colgroup>
                      <tbody>
                        {[...overdue.slice(0, 6), ...overdue.slice(0, 6)].map((f, index) => (
                          <tr
                            key={`${f.id}-${index}`}
                            aria-hidden={index >= Math.min(overdue.length, 6) ? true : undefined}
                            className="h-11 border-b border-rose-100 transition-colors hover:bg-white/45"
                          >
                            <td className="truncate px-3 py-3 text-sm font-bold text-indigo-700">{studentName(f.studentId)}</td>
                            <td className="truncate px-3 py-3 text-xs font-medium text-slate-600">{className(f.classId).split('–')[0]}</td>
                            <td className="truncate px-3 py-3 text-right text-sm font-bold text-rose-700">
                              LKR {(f.amount - f.paid).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-[#dff9ef] via-[#e9fbf5] to-[#d9f4f0] p-4 shadow-xl shadow-black/15 sm:p-5">
            <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald-300/55 blur-3xl" />
            <div className="relative mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-700">Monthly performance</p>
                <h2 className="mt-1 text-base font-semibold text-slate-900">Collection this month</h2>
                <p className="mt-1 text-xs text-slate-600">Your fee collection progress</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-lg">📊</div>
            </div>

            <div className="relative grid grid-cols-1 items-center gap-5 sm:grid-cols-[minmax(0,1fr)_170px]">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-600">Total collected</p>
                <p className="mt-1 break-words text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  LKR {curCollected.toLocaleString()}
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  Target: <span className="font-semibold text-slate-800">LKR {curExpected.toLocaleString()}</span>
                </p>

                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600">Collection progress</span>
                    <span className="font-bold" style={{ color: curPct >= 80 ? '#6ee7b7' : curPct >= 50 ? '#fcd34d' : '#fda4af' }}>
                      {curPct}%
                    </span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-slate-200 p-[2px]">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${Math.min(100, Math.max(0, curPct))}%`,
                        background: curPct >= 80
                          ? 'linear-gradient(90deg, #10b981, #6ee7b7)'
                          : curPct >= 50
                            ? 'linear-gradient(90deg, #d97706, #fcd34d)'
                            : 'linear-gradient(90deg, #e11d48, #fda4af)',
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center">
                <div
                  className="relative flex h-36 w-36 items-center justify-center rounded-full shadow-[0_8px_35px_rgba(0,0,0,0.22)]"
                  style={{
                    background: `conic-gradient(#34d399 ${Math.min(100, Math.max(0, curPct))}%, rgba(148,163,184,0.18) 0)`,
                  }}
                  role="img"
                  aria-label={`${curPct}% of fees collected`}
                >
                  <div className="flex h-[116px] w-[116px] flex-col items-center justify-center rounded-full border border-slate-100 bg-white">
                    <span className="text-2xl font-extrabold text-slate-900">{curPct}%</span>
                    <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Collected</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="text-xs font-semibold text-emerald-800">Paid records</span>
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {curFees.filter((f) => feeStatus(f) === 'paid').length}
                </div>
              </div>
              <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  <span className="text-xs font-semibold text-rose-800">Unpaid records</span>
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {curFees.filter((f) => feeStatus(f) === 'unpaid').length}
                </div>
              </div>
            </div>
          </div>
        </section>

        <footer className="pb-5 pt-6 text-center text-[10px] font-medium uppercase tracking-[0.18em] text-slate-700">
          Class management · Dashboard overview
        </footer>
      </div>
    </main>
  );
}
