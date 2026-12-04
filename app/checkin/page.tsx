'use client';

import React, { useState, useEffect, useRef, useTransition, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Navbar from '@/components/Navbar';
import VisitorQrModal from '@/components/VisitorQrModal';
import {
  getSession,
  subscribeSettings,
  subscribeOfficerParkings,
  createParkingRecord,
  formatIDR,
  formatDateTime,
  formatPlateNumber,
  formatVehicleType,
  DEFAULT_SETTINGS,
} from '@/lib/storage';
import { UserAccount, VehicleType, ParkingSettings, ParkingRecord, PaymentMethod } from '@/lib/types';
import { Car, Bike, Truck, CheckCircle2, History, Banknote, Sparkles, AlertCircle, QrCode, X, Eye } from 'lucide-react';

function CheckinContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [user, setUser] = useState<UserAccount | null>(null);

  // Settings & Fees
  const [settings, setSettings] = useState<ParkingSettings>(DEFAULT_SETTINGS);

  // Vehicle type selection
  const queryType = searchParams?.get('type') as VehicleType | null;
  const [vehicleType, setVehicleType] = useState<VehicleType>('mobil');

  // Payment Method selection: CASH vs QRIS
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [showQrisModal, setShowQrisModal] = useState(false);

  // Visitor QR Ticket modal after successful check-in
  const [activeVisitorQr, setActiveVisitorQr] = useState<ParkingRecord | null>(null);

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

  // Subscribe to settings
  useEffect(() => {
    const unsubSettings = subscribeSettings((s) => setSettings(s));
    return () => {
      unsubSettings();
    };
  }, []);

  // Subscribe to officer's own parkings only (hemat 95% Firestore reads & lebih cepat)
  useEffect(() => {
    if (!user) return;
    const unsubParkings = subscribeOfficerParkings(user.name, (officerRecords) => {
      setMyRecords(officerRecords);
    });

    return () => {
      unsubParkings();
    };
  }, [user]);

  // Current fee based on vehicle type
  const getFeeForType = (type: VehicleType) => {
    switch (type) {
      case 'mobil':
        return settings.car_fee;
      case 'motor':
        return settings.bike_fee;
      case 'box':
        return settings.box_fee ?? 30000;
      default:
        return settings.car_fee;
    }
  };

  const currentFee = getFeeForType(vehicleType);

  // Personal metrics for the attendant (memoized)
  const { myTotalCash, myTotalQris, myTotalCount } = useMemo(() => {
    let cash = 0;
    let qris = 0;
    for (const r of myRecords) {
      if (r.payment_method === 'QRIS') {
        qris += r.fee || 0;
      } else {
        cash += r.fee || 0;
      }
    }
    return { myTotalCash: cash, myTotalQris: qris, myTotalCount: myRecords.length };
  }, [myRecords]);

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
          payment_method: paymentMethod,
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
        setActiveVisitorQr(newRecord);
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
        {/* Vehicle Type Selector (Mobil, Motor, Mobil Box / Food Truck) */}
        <div className="grid grid-cols-3 gap-2 mb-4 bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setVehicleType('mobil');
              inputRef.current?.focus();
            }}
            className={`py-2.5 px-2 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-all cursor-pointer ${
              vehicleType === 'mobil'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-1 ring-emerald-400'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Car className="w-4 h-4 shrink-0" />
            <span className="truncate">Mobil ({formatIDR(settings.car_fee)})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setVehicleType('motor');
              inputRef.current?.focus();
            }}
            className={`py-2.5 px-2 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-all cursor-pointer ${
              vehicleType === 'motor'
                ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 ring-1 ring-blue-400'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Bike className="w-4 h-4 shrink-0" />
            <span className="truncate">Motor ({formatIDR(settings.bike_fee)})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setVehicleType('box');
              inputRef.current?.focus();
            }}
            className={`py-2.5 px-2 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-all cursor-pointer ${
              vehicleType === 'box'
                ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30 ring-1 ring-amber-400'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Truck className="w-4 h-4 shrink-0" />
            <span className="truncate">Box / Food Truck ({formatIDR(settings.box_fee ?? 30000)})</span>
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
                <div className="text-xs text-emerald-400 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                  <span>Berhasil Masuk</span>
                  <span>&bull;</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    lastSubmitted.payment_method === 'QRIS'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}>
                    {lastSubmitted.payment_method === 'QRIS' ? 'QRIS LUNAS' : 'TUNAI LUNAS'}
                  </span>
                </div>
                <div className="text-xl font-black text-white tracking-wider">
                  {lastSubmitted.plate_number}
                </div>
                <div className="text-[11px] text-emerald-300/80">
                  {formatVehicleType(lastSubmitted.vehicle_type)} &bull; {formatIDR(lastSubmitted.fee)}
                </div>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <div className="text-right text-xs text-emerald-400 font-mono">
                {new Date(lastSubmitted.entry_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
              </div>
              <button
                type="button"
                onClick={() => setActiveVisitorQr(lastSubmitted)}
                className="px-2.5 py-1 rounded-lg bg-white text-slate-950 hover:bg-emerald-100 font-black text-[11px] flex items-center gap-1 shadow cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR Tiket</span>
              </button>
            </div>
          </div>
        )}

        {/* Input Form Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl">
          {/* Pilihan Metode Pembayaran: Tunai vs QRIS */}
          <div className="grid grid-cols-2 gap-2 mb-4 bg-slate-950 p-1.5 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => setPaymentMethod('CASH')}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                paymentMethod === 'CASH'
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-1 ring-emerald-400'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <Banknote className="w-4 h-4" />
              <span>Bayar Tunai</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPaymentMethod('QRIS');
                setShowQrisModal(true);
              }}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                paymentMethod === 'QRIS'
                  ? 'bg-sky-600 text-white shadow-lg shadow-sky-600/30 ring-1 ring-sky-400'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>Scan QRIS</span>
            </button>
          </div>

          {/* Quick Banner jika QRIS aktif */}
          {paymentMethod === 'QRIS' && (
            <div className="mb-4 p-3 rounded-2xl bg-sky-950/50 border border-sky-500/40 flex items-center justify-between text-xs animate-in fade-in duration-150">
              <div className="flex items-center gap-2.5 text-sky-200">
                <div className="p-2 rounded-xl bg-sky-500/20 text-sky-400">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-white">QRIS OEMAH JUARE CCM Aktif</div>
                  <div className="text-[10px] text-sky-300">NMID: ID1025464226709 &bull; {formatIDR(currentFee)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQrisModal(true)}
                className="py-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-sky-600/20 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Lihat QR</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-400" /> Input Plat Nomor
            </span>
            <span className={`text-xs px-2.5 py-1 rounded-full font-bold border ${
              paymentMethod === 'QRIS'
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
            }`}>
              Tarif: {formatIDR(currentFee)} ({paymentMethod === 'QRIS' ? 'QRIS' : 'TUNAI'})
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
            {paymentMethod === 'CASH' ? (
              <button
                type="submit"
                disabled={isPending}
                className="w-full py-4 px-4 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 hover:from-emerald-500 hover:to-teal-400 active:scale-[0.98] rounded-2xl text-slate-950 font-black text-lg transition-all shadow-xl shadow-emerald-500/25 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50"
              >
                <Banknote className="w-6 h-6" />
                <span>SIMPAN (BAYAR TUNAI {formatIDR(currentFee)})</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={isPending}
                className="w-full py-4 px-4 bg-gradient-to-r from-sky-600 via-sky-500 to-indigo-500 hover:from-sky-500 hover:to-indigo-400 active:scale-[0.98] rounded-2xl text-white font-black text-lg transition-all shadow-xl shadow-sky-500/25 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50"
              >
                <QrCode className="w-6 h-6" />
                <span>SIMPAN (LUNAS QRIS {formatIDR(currentFee)})</span>
              </button>
            )}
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
                        {formatVehicleType(r.vehicle_type)} &bull; {formatDateTime(r.entry_time)}
                      </div>
                    </div>
                    <div className="text-right flex items-center gap-2.5">
                      <div>
                        <div className="font-bold text-white">{formatIDR(r.fee)}</div>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                          r.payment_method === 'QRIS'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}>
                          {r.payment_method === 'QRIS' ? 'QRIS' : 'TUNAI'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveVisitorQr(r)}
                        title="Tampilkan QR Tiket"
                        className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 cursor-pointer"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </main>

      {/* Floating Bottom Bar: Attendant Personal Cash & QRIS Counter */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-4 py-2.5">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          {/* Uang Tunai Fisik di Kantong */}
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">
                Kas di Kantong
              </div>
              <div className="text-sm font-black text-amber-300">
                {formatIDR(myTotalCash)}
              </div>
            </div>
          </div>

          {/* QRIS Digital */}
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400 shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">
                QRIS Masuk
              </div>
              <div className="text-sm font-black text-sky-300">
                {formatIDR(myTotalQris)}
              </div>
            </div>
          </div>

          {/* Total Unit */}
          <div className="text-right pl-2 border-l border-slate-800">
            <div className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">
              Total Unit
            </div>
            <div className="text-sm font-black text-white">
              {myTotalCount}
            </div>
          </div>
        </div>
      </footer>

      {/* QRIS Modal Popup */}
      {showQrisModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col items-center text-center">
            <div className="w-full flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-sky-400 uppercase tracking-wider">
                <QrCode className="w-4 h-4" /> QRIS Pembayaran Parkir
              </div>
              <button
                type="button"
                onClick={() => setShowQrisModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Nominal Box */}
            <div className="w-full py-2 px-3 mb-3 bg-slate-950 border border-slate-800 rounded-2xl flex items-center justify-between">
              <span className="text-xs text-slate-400">Total Tagihan:</span>
              <span className="text-base font-black text-sky-300">{formatIDR(currentFee)}</span>
            </div>

            {/* QRIS Image Card */}
            <div className="bg-white p-3 rounded-2xl shadow-xl w-full flex flex-col items-center">
              <img
                src="/qris.jpg?v=2"
                alt="QRIS OEMAH JUARE CCM"
                className="w-full max-w-[260px] h-auto object-contain rounded-xl"
              />
            </div>

            <p className="text-[11px] text-slate-400 mt-3 mb-4">
              Arahkan layar HP ini ke pengendara untuk di-scan via GoPay, BCA, OVO, Dana, ShopeePay, Livin dll.
            </p>

            <button
              type="button"
              onClick={() => setShowQrisModal(false)}
              className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-lg shadow-sky-600/30 cursor-pointer"
            >
              Tutup & Siap Simpan
            </button>
          </div>
        </div>
      )}

      {/* Visitor QR Ticket Modal (Ready to photograph by visitor) */}
      <VisitorQrModal
        record={activeVisitorQr}
        eventName={settings.event_name}
        onClose={() => {
          setActiveVisitorQr(null);
          setTimeout(() => {
            inputRef.current?.focus();
          }, 50);
        }}
      />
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
