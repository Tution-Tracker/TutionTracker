'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/Authentication';
import ConfirmDialog from '@/components/ConfirmDialog';

export default function Header({
  onMenuClick,
  label = 'TuitionTracker',
}: {
  onMenuClick: () => void;
  label?: string;
}) {
  const { logout } = useAuth();
  const router = useRouter();
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);

  async function handleLogout() {
    setLogoutBusy(true);
    try {
      await logout();
      setLogoutConfirmOpen(false);
      router.replace('/login');
    } finally {
      setLogoutBusy(false);
    }
  }

  return (
    <>
      <header className="md:hidden sticky top-0 z-30 h-14 shrink-0 bg-nav border-b border-navBorder flex items-center gap-3 px-4">
        <button
          onClick={onMenuClick}
          aria-label="Open menu"
          className="text-foreground text-xl leading-none p-1 -ml-1 shrink-0"
        >
          ☰
        </button>

        <Link
          href="/dashboard"
          aria-label="Go to dashboard"
          className="flex min-w-0 flex-1 items-center gap-2 font-bold text-foreground text-lg"
        >
          <img
            src="/icons/student.png"
            alt="logo"
            className="h-5 w-5 shrink-0 object-contain"
          />
          <span className="truncate">{label}</span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/dashboard/profile"
            aria-label="Open profile"
            title="Profile"
            className="flex h-9 w-9 items-center justify-center rounded-full text-foreground hover:bg-card2"
          >
            <img
              src="/icons/user.png"
              alt=""
              className="h-6 w-6 object-contain"
            />
          </Link>
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-card2 hover:text-red"
          >
            <i className="ti ti-logout text-lg" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Sign out?"
        message="Are you sure you want to sign out of your account?"
        confirmLabel="Yes, sign out"
        busy={logoutBusy}
        busyLabel="Signing out…"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
      />
    </>
  );
}
