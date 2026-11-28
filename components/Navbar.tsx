'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { getSession, clearSession } from '@/lib/storage';
import { isFirebaseConfigured } from '@/lib/firebase';
import { LogOut, ShieldCheck, Car, Bike, LogIn, Wifi } from 'lucide-react';
import { UserAccount } from '@/lib/types';

interface NavbarProps {
  user: UserAccount | null;
  title?: string;
  subtitle?: string;
}

export default function Navbar({ user, title, subtitle }: NavbarProps) {
  const router = useRouter();

  const handleLogout = () => {
    clearSession();
    router.push('/');
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'checkin_car':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            <Car className="w-3.5 h-3.5" /> Gate Mobil
          </span>
        );
      case 'checkin_bike':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
            <Bike className="w-3.5 h-3.5" /> Gate Motor
          </span>
        );
      case 'checkout':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <LogOut className="w-3.5 h-3.5" /> Gate Keluar
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30">
            <ShieldCheck className="w-3.5 h-3.5" /> Koordinator / Admin
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-4 py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        {/* Brand & Page Info */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center font-black text-slate-950 text-lg shadow-lg shadow-emerald-500/20 shrink-0">
            P
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-100 truncate flex items-center gap-2">
              {title || 'Parkir Event'}
              <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-normal">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-live-dot"></span>
                {isFirebaseConfigured ? 'Cloud Sync' : 'Local Live'}
              </span>
            </h1>
            {subtitle && (
              <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        {/* User Info & Actions */}
        {user ? (
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-xs font-medium text-slate-200">{user.name}</span>
              {getRoleBadge(user.role)}
            </div>
            <div className="sm:hidden">
              {getRoleBadge(user.role)}
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-400 hover:text-red-400 transition-all border border-slate-700/60"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => router.push('/')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-all shadow-md shadow-emerald-600/20"
          >
            <LogIn className="w-3.5 h-3.5" /> Login
          </button>
        )}
      </div>
    </header>
  );
}
