'use client';

import { useEffect, useRef, useState } from 'react';
import { subscribeClasses, subscribeAllSchedules } from '@/lib/classesApi';
import { subscribeFees, feeStatus } from '@/lib/feesApi';
import { runAutoNotificationCheck } from '@/lib/notificationsApi';

type DataRecord = Record<string, unknown>;
type FeeRecord = DataRecord & {
  month: string;
  paid: number;
  amount: number;
};

// Headless component: triggers automatic notification checks once all data loads
export default function NotificationsAutoCheck(): null {
  const [classes, setClasses] = useState<DataRecord[] | null>(null);
  const [schedules, setSchedules] = useState<DataRecord[] | null>(null);
  const [fees, setFees] = useState<FeeRecord[] | null>(null);
  const ranRef = useRef<boolean>(false);

  // Subscribe to required Firestore collections on mount
  useEffect(() => {
    const u1 = subscribeClasses(setClasses);
    const u2 = subscribeAllSchedules((map) => {
      setSchedules(Object.values(map).flat() as unknown as DataRecord[]);
    });
    const u3 = subscribeFees((fees) => setFees(fees as unknown as FeeRecord[]));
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
    runAutoNotificationCheck({
      classes,
      schedules,
      fees,
      feeStatusFn: (fee) => feeStatus(fee as unknown as Parameters<typeof feeStatus>[0]),
    }).catch(() => {});
  }, [classes, schedules, fees]);

  return null;
}
