'use client';

import React, { useState, useEffect, useRef, useTransition, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Navbar from '@/components/Navbar';
import {
  getSession,
  subscribeSettings,
  subscribeParkings,
  createParkingRecord,
  formatIDR,
  formatDateTime,
  formatPlateNumber,
  DEFAULT_SETTINGS,
} from '@/lib/storage';
import { UserAccount, VehicleType, ParkingSettings, ParkingRecord } from '@/lib/types';
import { Car, Bike, CheckCircle2, History, Banknote, Sparkles, AlertCircle } from 'lucide-react';

function CheckinContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [user, setUser] = useState<UserAccount | null>(null);

  // Settings & Fees
  const [settings, setSettings] = useState<ParkingSettings>(DEFAULT_SETTINGS);

  // Vehicle type selection
  const queryType = searchParams?.get('type') as VehicleType | null;
  const [vehicleType, setVehicleType] = useState<VehicleType>('mobil');

  // Input states
  const [plateNumber, setPlateNumber] = useState('');
  const [lastSubmitted, setLastSubmitted] = useState<ParkingRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isPending, startTransition] = useTransition();

  // Attendant's personal transaction history
  const [myRecords, setMyRecords] = useState<ParkingRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // Audio Beep generator via Web Audio API (No external assets needed)
  const playSuccessSound = () => {
    try {
      if (typeof window !== 'undefined' && 'AudioContext' in window) {
        const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.15); // A5
        gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
      }
    } catch {
      // Audio might be blocked by autoplay policies
    }
  };

  // Auth check & init
  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.push('/');
      return;
    }
    setUser(session);

    // Default vehicle type based on user role or query param
    if (session.role === 'checkin_bike' || queryType === 'motor') {
      setVehicleType('motor');
    } else {
      setVehicleType('mobil');
    }

    // Auto-focus input
    setTimeout(() => {
      inputRef.current?.focus();
    }, 200);
  }, [router, queryType]);

  // Subscribe to settings & parkings
  useEffect(() => {
    const unsubSettings = subscribeSettings((s) => setSettings(s));
    const unsubParkings = subscribeParkings((all) => {
      if (user) {
        const filtered = all.filter((r) => r.entry_officer === user.name);
        setMyRecords(filtered);
      }
    });

    return () => {
      unsubSettings();
      unsubParkings();
    };
  }, [user]);

  // Current fee based on vehicle type
  const currentFee = vehicleType === 'mobil' ? settings.car_fee : settings.bike_fee;

  // Personal metrics for the attendant
  const myTotalCash = myRecords.reduce((acc, curr) => acc + (curr.fee || 0), 0);
  const myTotalCount = myRecords.length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = formatPlateNumber(plateNumber);

    if (!formatted || formatted.length < 3) {
      setErrorMsg('Masukkan plat nomor yang valid (minimal 3 karakter).');
      inputRef.current?.focus();
      return;
    }

    setErrorMsg('');

    startTransition(async () => {
      try {
        const newRecord = await createParkingRecord({
          plate_number: formatted,
          vehicle_type: vehicleType,
          fee: currentFee,
          entry_officer: user ? user.name : 'Petugas Check-In',
        });

        // Haptic feedback (Vibrate)
        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate([40, 30, 40]);
          } catch {
            // vibration not supported
          }
        }

        playSuccessSound();
        setLastSubmitted(newRecord);
        setPlateNumber('');

        // Refocus immediately for next car
        setTimeout(() => {
          inputRef.current?.focus();
        }, 50);
      } catch {
        setErrorMsg('Gagal menyimpan transaksi. Coba lagi.');
      }
    });
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col pb-28">
      <Navbar
        user={user}
        title="Pintu Masuk (Check-In)"
        subtitle={settings.event_name}
      />

      <main className="flex-1 max-w-xl w-full mx-auto p-4 flex flex-col justify-start">
        {/* Vehicle Type Selector (Jika admin atau akun bebas) */}
        <div className="grid grid-cols-2 gap-2 mb-4 bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setVehicleType('mobil');
              inputRef.current?.focus();
            }}
            className={`py-3 px-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
              vehicleType === 'mobil'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-1 ring-emerald-400'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>Mobil ({formatIDR(settings.car_fee)})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setVehicleType('motor');
              inputRef.current?.focus();
            }}
            className={`py-3 px-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
              vehicleType === 'motor'
                ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 ring-1 ring-blue-400'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Bike className="w-4 h-4" />
            <span>Motor ({formatIDR(settings.bike_fee)})</span>
          </button>
        </div>

        {/* Success Banner Flash */}
        {lastSubmitted && (
          <div className="mb-4 p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 shadow-xl flex items-center justify-between animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs text-emerald-400 font-semibold uppercase tracking-wider">
                  Berhasil Masuk &bull; Tunai Lunas
                </div>
                <div className="text-xl font-black text-white tracking-wider">
                  {lastSubmitted.plate_number}
                </div>
                <div className="text-[11px] text-emerald-300/80">
                  {lastSubmitted.vehicle_type === 'mobil' ? 'Mobil' : 'Motor'} &bull; {formatIDR(lastSubmitted.fee)}
                </div>
              </div>
            </div>
            <div className="text-right text-xs text-emerald-400 font-mono">
              {new Date(lastSubmitted.entry_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        )}

        {/* Input Form Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-400" /> Input Plat Nomor
            </span>
            <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
              Tarif Flat: {formatIDR(currentFee)}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="relative">
                <input
                  ref={inputRef}
                  type="text"
                  value={plateNumber}
                  onChange={(e) => {
                    setPlateNumber(e.target.value.toUpperCase());
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="B 1234 ABC"
                  autoFocus
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck="false"
                  className="w-full text-center py-4 px-4 bg-slate-950 border-2 border-slate-700 rounded-2xl text-2xl sm:text-3xl font-black tracking-widest text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/20 transition-all uppercase"
                />
              </div>

              {errorMsg && (
                <div className="mt-2 text-xs text-red-400 flex items-center gap-1.5 font-medium">
                  <AlertCircle className="w-4 h-4" /> {errorMsg}
                </div>
              )}
            </div>

            {/* Quick Prefix Suggestions */}
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="text-[11px] text-slate-500 font-semibold mr-1">Awalan Cepat:</span>
              {['B', 'D', 'F', 'A', 'T'].map((prefix) => (
                <button
                  key={prefix}
                  type="button"
                  onClick={() => {
                    setPlateNumber((prev) => {
                      if (!prev) return prefix + ' ';
                      return prefix + ' ' + prev.replace(/^[A-Z]+\s*/, '');
                    });
                    inputRef.current?.focus();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 active:scale-95 transition-all"
                >
                  {prefix}
                </button>
              ))}
            </div>

            {/* Giant Submit Button */}
            <button
              type="submit"
              disabled={isPending}
              className="w-full py-4 px-4 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 hover:from-emerald-500 hover:to-teal-400 active:scale-[0.98] rounded-2xl text-slate-950 font-black text-lg transition-all shadow-xl shadow-emerald-500/25 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50"
            >
              <Banknote className="w-6 h-6" />
              <span>SIMPAN & BAYAR TUNAI</span>
            </button>
          </form>
        </div>

        {/* Toggle History List */}
        <div className="mt-5">
          <button
            type="button"
            onClick={() => setShowHistory(!showHistory)}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900/60 hover:bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-400 hover:text-slate-200 flex items-center justify-between transition-all"
          >
            <span className="flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-400" /> Riwayat Input Petugas ({myTotalCount})
            </span>
            <span className="text-[11px] text-slate-500 font-normal">
              {showHistory ? 'Sembunyikan' : 'Tampilkan'}
            </span>
          </button>

          {showHistory && (
            <div className="mt-2 space-y-2 max-h-64 overflow-y-auto pr-1">
              {myRecords.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-500">
                  Belum ada kendaraan yang diinput pada shift ini.
                </div>
              ) : (
                myRecords.slice(0, 15).map((r) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-white tracking-wider">{r.plate_number}</div>
                      <div className="text-[10px] text-slate-400">
                        {r.vehicle_type === 'mobil' ? 'Mobil' : 'Motor'} &bull; {formatDateTime(r.entry_time)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-emerald-400">{formatIDR(r.fee)}</div>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                        TUNAI
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </main>

      {/* Floating Bottom Bar: Attendant Personal Cash Counter */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                Total Uang di Kantong
              </div>
              <div className="text-base font-black text-amber-300">
                {formatIDR(myTotalCash)}
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Kendaraan Diinput
            </div>
            <div className="text-base font-black text-white">
              {myTotalCount} <span className="text-xs font-normal text-slate-400">Unit</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function CheckinPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Memuat Check-In...
      </div>
    }>
      <CheckinContent />
    </Suspense>
  );
}
