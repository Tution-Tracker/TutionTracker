'use client';

import { useEffect, useMemo, useState } from 'react';
import { subscribeClasses, subscribeAllSchedules } from '@/lib/classesApi';
import { subscribeStudents } from '@/lib/studentsApi';
import { MONTHS, todayStr, getDayScheduleDetails } from '@/lib/dateUtils';
import GlobalDateActionsModal from '@/components/GlobalDateActionsModal';


// Official Sri Lankan holiday dates. 2026: Government holiday calendar / Gazette.
// 2027: Ministry of Home Affairs Sri Lanka desk calendar (subject to variation).
const OFFICIAL_HOLIDAYS: Record<string, { name: string; type: 'poya' | 'public' }[]> = {
  '2026-01-03': [{ name: 'Duruthu Full Moon Poya Day', type: 'poya' }],
  '2026-01-15': [{ name: 'Tamil Thai Pongal Day', type: 'public' }],
  '2026-02-01': [{ name: 'Navam Full Moon Poya Day', type: 'poya' }],
  '2026-02-04': [{ name: 'Independence Day', type: 'public' }],
  '2026-02-15': [{ name: 'Maha Sivarathri Day', type: 'public' }],
  '2026-03-02': [{ name: 'Medin Full Moon Poya Day', type: 'poya' }],
  '2026-03-21': [{ name: 'Id-Ul-Fitr (Ramazan Festival Day)', type: 'public' }],
  '2026-04-01': [{ name: 'Bak Full Moon Poya Day', type: 'poya' }],
  '2026-04-03': [{ name: 'Good Friday', type: 'public' }],
  '2026-04-13': [{ name: 'Day Prior to Sinhala & Tamil New Year', type: 'public' }],
  '2026-04-14': [{ name: 'Sinhala & Tamil New Year Day', type: 'public' }],
  '2026-05-01': [
    { name: 'Vesak Full Moon Poya Day', type: 'poya' },
    { name: 'May Day (International Workers’ Day)', type: 'public' },
  ],
  '2026-05-02': [{ name: 'Day Following Vesak Full Moon Poya Day', type: 'public' }],
  '2026-05-28': [{ name: 'Id-Ul-Alha (Hadji Festival Day)', type: 'public' }],
  '2026-05-30': [{ name: 'Adhi Poson Full Moon Poya Day', type: 'poya' }],
  '2026-06-29': [{ name: 'Poson Full Moon Poya Day', type: 'poya' }],
  '2026-07-29': [{ name: 'Esala Full Moon Poya Day', type: 'poya' }],
  '2026-08-26': [{ name: 'Milad-Un-Nabi (Holy Prophet’s Birthday)', type: 'public' }],
  '2026-08-27': [{ name: 'Nikini Full Moon Poya Day', type: 'poya' }],
  '2026-09-26': [{ name: 'Binara Full Moon Poya Day', type: 'poya' }],
  '2026-10-25': [{ name: 'Vap Full Moon Poya Day', type: 'poya' }],
  '2026-11-08': [{ name: 'Deepavali Festival Day', type: 'public' }],
  '2026-11-24': [{ name: 'Ill Full Moon Poya Day', type: 'poya' }],
  '2026-12-23': [{ name: 'Unduvap Full Moon Poya Day', type: 'poya' }],
  '2026-12-25': [{ name: 'Christmas Day', type: 'public' }],

  '2027-01-15': [{ name: 'Tamil Thai Pongal Day', type: 'public' }],
  '2027-01-22': [{ name: 'Duruthu Full Moon Poya Day', type: 'poya' }],
  '2027-02-04': [{ name: 'Independence Day', type: 'public' }],
  '2027-02-20': [{ name: 'Navam Full Moon Poya Day', type: 'poya' }],
  '2027-03-06': [{ name: 'Maha Sivarathri Day', type: 'public' }],
  '2027-03-10': [{ name: 'Id-Ul-Fitr (Ramazan Festival Day)', type: 'public' }],
  '2027-03-22': [{ name: 'Medin Full Moon Poya Day', type: 'poya' }],
  '2027-03-26': [{ name: 'Good Friday', type: 'public' }],
  '2027-04-13': [{ name: 'Day Prior to Sinhala & Tamil New Year', type: 'public' }],
  '2027-04-14': [{ name: 'Sinhala & Tamil New Year Day', type: 'public' }],
  '2027-04-20': [{ name: 'Bak Full Moon Poya Day', type: 'poya' }],
  '2027-05-01': [{ name: 'May Day (International Workers’ Day)', type: 'public' }],
  '2027-05-17': [{ name: 'Id-Ul-Alha (Hadji Festival Day)', type: 'public' }],
  '2027-05-19': [{ name: 'Vesak Full Moon Poya Day', type: 'poya' }],
  '2027-05-20': [{ name: 'Day Following Vesak Full Moon Poya Day', type: 'public' }],
  '2027-06-18': [{ name: 'Poson Full Moon Poya Day', type: 'poya' }],
  '2027-07-18': [{ name: 'Esala Full Moon Poya Day', type: 'poya' }],
  '2027-08-15': [{ name: 'Milad-Un-Nabi (Holy Prophet’s Birthday)', type: 'public' }],
  '2027-08-16': [{ name: 'Nikini Full Moon Poya Day', type: 'poya' }],
  '2027-09-15': [{ name: 'Binara Full Moon Poya Day', type: 'poya' }],
  '2027-10-15': [{ name: 'Vap Full Moon Poya Day', type: 'poya' }],
  '2027-10-28': [{ name: 'Deepavali Festival Day', type: 'public' }],
  '2027-11-13': [{ name: 'Ill Full Moon Poya Day', type: 'poya' }],
  '2027-12-13': [{ name: 'Unduvap Full Moon Poya Day', type: 'poya' }],
  '2027-12-25': [{ name: 'Christmas Day', type: 'public' }],
};

// Annual observances are marked as special days, not as public holidays.
const SPECIAL_DAYS: Record<string, string> = {
  '01-01': 'New Year’s Day',
  '02-14': 'Valentine’s Day',
  '03-08': 'International Women’s Day',
  '04-07': 'World Health Day',
  '05-05': 'World Portuguese Language Day',
  '06-05': 'World Environment Day',
  '08-12': 'International Youth Day',
  '09-08': 'International Literacy Day',
  '10-01': 'Children’s Day & Elders’ Day (Sri Lanka)',
  '10-06': 'Teachers’ Day (Sri Lanka)',
  '12-10': 'Human Rights Day',
};

const MONTH_THEMES = [
  { hero: 'from-sky-600 via-cyan-600 to-teal-500', tint: 'from-sky-50/80 to-cyan-50/30', accent: 'text-sky-700' },
  { hero: 'from-rose-600 via-pink-600 to-fuchsia-500', tint: 'from-rose-50/80 to-pink-50/30', accent: 'text-rose-700' },
  { hero: 'from-emerald-600 via-teal-600 to-cyan-500', tint: 'from-emerald-50/80 to-teal-50/30', accent: 'text-emerald-700' },
  { hero: 'from-emerald-600 via-green-500 to-lime-500', tint: 'from-emerald-50/80 to-lime-50/30', accent: 'text-emerald-700' },
  { hero: 'from-violet-600 via-purple-600 to-indigo-500', tint: 'from-violet-50/80 to-purple-50/30', accent: 'text-violet-700' },
  { hero: 'from-teal-600 via-cyan-600 to-blue-500', tint: 'from-teal-50/80 to-cyan-50/30', accent: 'text-teal-700' },
  { hero: 'from-orange-600 via-amber-500 to-yellow-400', tint: 'from-orange-50/80 to-amber-50/30', accent: 'text-orange-700' },
  { hero: 'from-indigo-600 via-blue-600 to-sky-500', tint: 'from-indigo-50/80 to-blue-50/30', accent: 'text-indigo-700' },
  { hero: 'from-fuchsia-600 via-pink-600 to-rose-500', tint: 'from-fuchsia-50/80 to-pink-50/30', accent: 'text-fuchsia-700' },
  { hero: 'from-lime-600 via-green-600 to-emerald-500', tint: 'from-lime-50/80 to-green-50/30', accent: 'text-green-700' },
  { hero: 'from-slate-700 via-indigo-700 to-violet-600', tint: 'from-slate-50/80 to-indigo-50/30', accent: 'text-indigo-700' },
  { hero: 'from-blue-700 via-indigo-600 to-violet-600', tint: 'from-blue-50/80 to-violet-50/30', accent: 'text-blue-700' },
];

function getCalendarEvents(dateStr: string) {
  const official = OFFICIAL_HOLIDAYS[dateStr] || [];
  const special = SPECIAL_DAYS[dateStr.slice(5)] ? [{ name: SPECIAL_DAYS[dateStr.slice(5)], type: 'special' as const }] : [];
  return [...official, ...special];
}

const STATUS_CHIP = {
  scheduled: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200',
  cancelled: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 line-through',
  extra: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
};

export default function CalendarPage() {
  const now = new Date();
  const [classes, setClasses] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<Record<string, any>>({});
  const [students, setStudents] = useState<any[]>([]);
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    const u1 = subscribeClasses(setClasses);
    const u2 = subscribeAllSchedules(setSchedules);
    const u3 = subscribeStudents(setStudents);
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  const studentsByClassId = useMemo(() => {
    const map: Record<string, any[]> = {};
    classes.forEach((c) => {
      map[c.id] = students.filter((s) => s.classIds?.includes(c.id));
    });
    return map;
  }, [classes, students]);

  const activeClasses = useMemo(() => classes.filter((c) => !c.archived), [classes]);
  const monthTheme = MONTH_THEMES[calMonth];

  // Convert JS Sunday-first index (0) to a Monday-first calendar offset.
  const firstDay = (new Date(calYear, calMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const cells: Array<{ d: number; ds: string } | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ d, ds });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedEntries = selectedDate ? getDayScheduleDetails(activeClasses, schedules, selectedDate) : [];
  const selectedAddable = selectedDate
    ? activeClasses.filter((c) => !selectedEntries.some((e) => e.cls.id === c.id))
    : [];

  const goToPreviousMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    const current = new Date();
    setCalYear(current.getFullYear());
    setCalMonth(current.getMonth());
  };

  return (
    <main className="mx-auto w-full max-w-[1500px] space-y-6">
      <section className={`relative overflow-hidden rounded-2xl bg-gradient-to-r ${monthTheme.hero} px-6 py-6 text-white shadow-lg shadow-indigo-900/10 sm:px-8`}>
        <div className="pointer-events-none absolute -right-12 -top-24 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-28 right-1/3 h-56 w-56 rounded-full bg-fuchsia-300/20 blur-2xl" />
        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold tracking-wide text-indigo-100">
              <span className="rounded-lg bg-white/15 p-2">📅</span>
              CLASS PLANNER
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Calendar</h1>
            <p className="mt-1 max-w-xl text-sm text-indigo-100 sm:text-[15px]">
              Every class's schedule in one place
            </p>
          </div>
          <div className="flex items-center gap-2 self-start rounded-xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur-sm sm:self-auto">
            <span className="text-2xl">🗓️</span>
            <div>
              <div className="text-xs font-medium text-indigo-100">Active classes</div>
              <div className="text-xl font-bold leading-tight">{activeClasses.length}</div>
            </div>
          </div>
        </div>
      </section>

      <section className={`overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br ${monthTheme.tint} shadow-sm`}>
        <div className="flex flex-col gap-4 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Your schedule</p>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-800">
              {MONTHS[calMonth]} <span className={monthTheme.accent}>{calYear}</span>
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goToToday}
              className="mr-1 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Previous month"
              onClick={goToPreviousMonth}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-lg font-semibold text-slate-600 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={goToNextMonth}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-lg font-semibold text-slate-600 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              ›
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-6">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Legend</span>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Scheduled
          </span>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Cancelled
          </span>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" style={{ backgroundColor: "#f59e0b" }} /> Extra
          </span>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-violet-500" /> Poya
          </span>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Public holiday
          </span>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-500" /> Special day
          </span>
          <span className="ml-auto inline-flex items-center gap-2 text-xs font-medium text-indigo-700">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-600 ring-4 ring-indigo-100" /> Today
          </span>
        </div>

        <div className="p-2 sm:p-5">
          <div className="mb-2 grid grid-cols-7 gap-1 sm:gap-2">
            {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => (
              <div key={day} className="py-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:text-xs">
                <span className="hidden sm:inline">{day}</span>
                <span className="sm:hidden">{day.slice(0, 3)}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {cells.map((cell, i) => {
              if (!cell) {
                return <div key={`empty-${i}`} className="min-h-[100px] rounded-xl bg-slate-50/50 sm:min-h-[132px]" />;
              }

              const { d, ds } = cell;
              const isToday = ds === todayStr();
              const entries = getDayScheduleDetails(activeClasses, schedules, ds);
              const events = getCalendarEvents(ds);
              const visible = entries.slice(0, 3);
              const overflow = entries.length - visible.length;
              const hasPoya = events.some((event) => event.type === 'poya');
              const hasPublicHoliday = events.some((event) => event.type === 'public');

              return (
                <button
                  type="button"
                  key={ds}
                  onClick={() => setSelectedDate(ds)}
                  aria-label={`${MONTHS[calMonth]} ${d}, ${entries.length} scheduled items${events.length ? `, ${events.map((event) => event.name).join(", ")}` : ""}`}
                  className={`group min-h-[100px] min-w-0 rounded-xl border p-1.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md sm:min-h-[132px] sm:p-2.5 ${
                    isToday
                      ? 'border-indigo-300 bg-indigo-50/80 shadow-sm ring-2 ring-indigo-100'
                      : hasPoya
                        ? 'border-violet-200 bg-violet-50/70 hover:bg-violet-100/70'
                        : hasPublicHoliday
                          ? 'border-orange-200 bg-orange-50/70 hover:bg-orange-100/70'
                          : i % 7 === 6
                            ? 'border-pink-300 bg-gradient-to-br from-pink-200 via-rose-100 to-pink-200 hover:from-pink-300 hover:via-rose-200 hover:to-pink-300'
                            : i % 7 === 5
                              ? 'border-slate-400 bg-gradient-to-br from-slate-300 via-slate-200 to-gray-300 hover:from-slate-400 hover:via-slate-300 hover:to-gray-400'
                              : 'border-slate-200 bg-white/90 hover:bg-indigo-50/50'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold sm:h-8 sm:w-8 sm:text-sm ${
                      isToday
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 group-hover:bg-indigo-100 group-hover:text-indigo-700'
                    }`}>
                      {d}
                    </span>
                    {entries.length > 0 && (
                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                        {entries.length}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    {events.map((event, eventIndex) => (
                      <div
                        key={`${ds}-event-${eventIndex}`}
                        title={event.name}
                        className={`truncate rounded-md px-1.5 py-1 text-[9px] font-bold leading-tight sm:text-[10px] ${
                          event.type === 'poya'
                            ? 'bg-violet-100 text-violet-800 ring-1 ring-inset ring-violet-200'
                            : event.type === 'public'
                              ? 'bg-orange-100 text-orange-800 ring-1 ring-inset ring-orange-200'
                              : 'bg-fuchsia-100 text-fuchsia-800 ring-1 ring-inset ring-fuchsia-200'
                        }`}
                      >
                        {event.type === 'poya' ? '☸ ' : event.type === 'public' ? '★ ' : '✦ '}
                        {event.name}
                      </div>
                    ))}
                    {visible.map(({ cls, status }) => (
                      <div
                        key={cls.id}
                        className={`truncate rounded-md px-1.5 py-1 text-[10px] font-semibold leading-tight sm:text-xs ${STATUS_CHIP[status]}`}
                        title={String(cls.name)}
                      >
                        {String(cls.name).split('–')[0].trim()}
                      </div>
                    ))}
                    {overflow > 0 && (
                      <div className="px-1 text-[10px] font-bold text-indigo-600 sm:text-xs">
                        +{overflow} more
                      </div>
                    )}
                  </div>
                  {entries.length === 0 && (
                    <div className="mt-2 hidden text-[10px] text-slate-300 group-hover:text-indigo-400 sm:block">
                      + Add session
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <div className="border-t border-slate-100 bg-white/70 px-4 py-3 text-xs text-slate-500 sm:px-6">
          Select any date to view its sessions, cancel a class, or add an extra session.
          <span className="mt-1 block text-[11px] text-slate-400">
            Sri Lankan official Poya and public holiday dates are included for 2026–2027. Future-year dates are shown only after an official calendar is added; special observances are not public holidays.
          </span>
        </div>
      </section>

      {selectedDate && (
        <GlobalDateActionsModal
          open={!!selectedDate}
          onClose={() => setSelectedDate(null)}
          dateStr={selectedDate}
          dayEntries={selectedEntries as any[]}
          addableClasses={selectedAddable}
          studentsByClassId={studentsByClassId}
          schedules={schedules}
        />
      )}
    </main>
  );
}
