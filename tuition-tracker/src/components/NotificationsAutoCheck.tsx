'use client';

import { useEffect, useRef, useState } from 'react';
import { subscribeClasses, subscribeAllSchedules } from '@/lib/classesApi';
import { subscribeFees, feeStatus } from '@/lib/feesApi';
import { runAutoNotificationCheck } from '@/lib/notificationsApi';

type DataRecord = Record<string, unknown>;

// Headless component: triggers automatic notification checks once all data loads
export default function NotificationsAutoCheck(): null {
  const [classes, setClasses] = useState<DataRecord[] | null>(null);
  const [schedules, setSchedules] = useState<DataRecord[] | null>(null);
  const [fees, setFees] = useState<DataRecord[] | null>(null);
  const ranRef = useRef<boolean>(false);

  // Subscribe to required Firestore collections on mount
  useEffect(() => {
    const u1 = subscribeClasses(setClasses);
    const u2 = subscribeAllSchedules(setSchedules);
    const u3 = subscribeFees(setFees);
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  // Run the notification check once after all three datasets are loaded
  useEffect(() => {
    if (ranRef.current) return;
    if (classes === null || schedules === null || fees === null) return;

    ranRef.current = true;
    runAutoNotificationCheck({ classes, schedules, fees, feeStatusFn: feeStatus }).catch(() => {});
  }, [classes, schedules, fees]);

  return null;
}
