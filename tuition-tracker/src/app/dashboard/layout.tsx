import type { ReactNode } from 'react';
import Sidebar from '@/components/Sidebar';
import RequireAuth from '@/components/RequireAuth';
import DashboardShell from '@/components/DashboardShell';
import NotificationsAutoCheck from '@/components/NotificationsAutoCheck';

export default function DashboardLayout({ children }: { children: ReactNode })  {
  return (
    <RequireAuth>
      <DashboardShell SidebarComponent={Sidebar}>{children}</DashboardShell>
        <NotificationsAutoCheck />
    </RequireAuth>
  );
}
