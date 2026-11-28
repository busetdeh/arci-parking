'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { authenticateUser, getSession, DEFAULT_USERS } from '@/lib/storage';
import { KeyRound, User, Car, Bike, LogOut, ShieldCheck, ArrowRight, Sparkles } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Auto redirect jika sudah login
  useEffect(() => {
    const session = getSession();
    if (session) {
      redirectByRole(session.role);
    }
  }, []);

  const redirectByRole = (role: string) => {
    switch (role) {
      case 'checkin_car':
        router.push('/checkin?type=mobil');
        break;
      case 'checkin_bike':
        router.push('/checkin?type=motor');
        break;
      case 'checkout':
        router.push('/checkout');
        break;
      case 'admin':
        router.push('/dashboard');
        break;
      default:
        router.push('/dashboard');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('Masukkan username dan password.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const user = await authenticateUser(username, password);
      if (user) {
        redirectByRole(user.role);
      } else {
        setError('Username atau password salah.');
      }
    } catch {
      setError('Terjadi kendala saat login.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickPreset = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    setError('');
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-md">
        {/* App Logo & Header */}
        <div className="text-center mb-6">
          <div className="inline-flex w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-600 via-emerald-500 to-teal-400 items-center justify-center font-black text-slate-950 text-3xl shadow-xl shadow-emerald-500/20 mb-3">
            P
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">Parkir Event Web App</h1>
          <p className="text-sm text-slate-400 mt-1">Sistem Parkir Cepat Konser Musik & Acara</p>
        </div>

        {/* Login Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-emerald-400" /> Masuk Petugas
          </h2>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-medium animate-shake">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: mobil1, motor1, keluar1"
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="w-full pl-10 pr-4 py-3 bg-slate-950/70 border border-slate-800 rounded-xl text-white placeholder:text-slate-600 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-medium"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
                Password
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full pl-10 pr-4 py-3 bg-slate-950/70 border border-slate-800 rounded-xl text-white placeholder:text-slate-600 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-medium"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] rounded-xl text-white font-bold text-sm transition-all shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Masuk ke Sistem</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Preset Selector for Easy Testing */}
          <div className="mt-6 pt-5 border-t border-slate-800/80">
            <p className="text-[11px] font-semibold text-slate-400 mb-2.5 flex items-center gap-1.5 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Akses Cepat Petugas Lapangan
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleQuickPreset('mobil1', '123')}
                className="p-2.5 rounded-xl bg-slate-950/50 hover:bg-slate-800 border border-slate-800/80 text-left text-slate-300 transition-all flex items-center gap-2 group"
              >
                <div className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 group-hover:scale-110 transition-transform">
                  <Car className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Gate Mobil 1</div>
                  <div className="text-[10px] text-slate-500">mobil1 / 123</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleQuickPreset('motor1', '123')}
                className="p-2.5 rounded-xl bg-slate-950/50 hover:bg-slate-800 border border-slate-800/80 text-left text-slate-300 transition-all flex items-center gap-2 group"
              >
                <div className="p-1 rounded-lg bg-blue-500/10 text-blue-400 group-hover:scale-110 transition-transform">
                  <Bike className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Gate Motor 1</div>
                  <div className="text-[10px] text-slate-500">motor1 / 123</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleQuickPreset('keluar1', '123')}
                className="p-2.5 rounded-xl bg-slate-950/50 hover:bg-slate-800 border border-slate-800/80 text-left text-slate-300 transition-all flex items-center gap-2 group"
              >
                <div className="p-1 rounded-lg bg-amber-500/10 text-amber-400 group-hover:scale-110 transition-transform">
                  <LogOut className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Gate Keluar 1</div>
                  <div className="text-[10px] text-slate-500">keluar1 / 123</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleQuickPreset('admin', '123')}
                className="p-2.5 rounded-xl bg-slate-950/50 hover:bg-slate-800 border border-slate-800/80 text-left text-slate-300 transition-all flex items-center gap-2 group"
              >
                <div className="p-1 rounded-lg bg-purple-500/10 text-purple-400 group-hover:scale-110 transition-transform">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Admin Dashboard</div>
                  <div className="text-[10px] text-slate-500">admin / 123</div>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="text-center mt-6 text-xs text-slate-500">
          Auto-sync Real-time &bull; Paperless &bull; Flat Fee Tunai
        </div>
      </div>
    </main>
  );
}
