'use client';

import React, { useState, useEffect, useRef, useTransition, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import QrScannerModal from '@/components/QrScannerModal';
import { parseParkingQRPayload } from '@/lib/qr';
import {
  getSession,
  subscribeSettings,
  subscribeParkings,
  checkoutParkingRecord,
  emergencyPayAndExit,
  formatIDR,
  formatDateTime,
  formatVehicleType,
  DEFAULT_SETTINGS,
} from '@/lib/storage';
import { UserAccount, ParkingRecord, ParkingSettings, VehicleType, PaymentMethod } from '@/lib/types';
import { Search, LogOut, CheckCircle2, Car, Bike, Truck, AlertTriangle, Clock, PlusCircle, X, QrCode, Banknote, Camera, ShieldCheck } from 'lucide-react';

export default function CheckoutPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserAccount | null>(null);
  const [settings, setSettings] = useState<ParkingSettings>(DEFAULT_SETTINGS);
  const [records, setRecords] = useState<ParkingRecord[]>([]);

  // Search input
  const [searchQuery, setSearchQuery] = useState('');
  const [lastExited, setLastExited] = useState<ParkingRecord | null>(null);
  const [isPending, startTransition] = useTransition();

  // Emergency Modal (Jika ada kendaraan belum tercatat masuk)
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyPlate, setEmergencyPlate] = useState('');
  const [emergencyType, setEmergencyType] = useState<VehicleType>('mobil');
  const [emergencyPaymentMethod, setEmergencyPaymentMethod] = useState<PaymentMethod>('CASH');

  // QR Scanner & Validation Feedback
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    status: 'VALID' | 'ALREADY_EXITED' | 'NOT_FOUND' | 'INVALID';
    plateNumber?: string;
    record?: ParkingRecord;
    message: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const recordsRef = useRef<ParkingRecord[]>(records);
  recordsRef.current = records;

  // Audio success feedback
  const playCheckoutSound = () => {
    try {
      if (typeof window !== 'undefined' && 'AudioContext' in window) {
        const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, audioCtx.currentTime); // A4
        osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.12); // A5
        gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
      }
    } catch {
      // Audio fallback
    }
  };

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.push('/');
      return;
    }
    setUser(session);

    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 200);
  }, [router]);

  useEffect(() => {
    const unsubSettings = subscribeSettings(s => setSettings(s));
    const unsubParkings = subscribeParkings(all => setRecords(all));

    return () => {
      unsubSettings();
      unsubParkings();
    };
  }, []);

  // Filter kendaraan yang masih aktif (PARKED) & memoized untuk 13k+ data
  const activeParked = useMemo(() => records.filter(r => r.status === 'PARKED'), [records]);
  const alreadyExitedList = useMemo(() => records.filter(r => r.status === 'EXITED'), [records]);

  // Filter pencarian: cocokkan nopol lengkap ATAU digit angka saja
  const cleanSearch = searchQuery.trim().toUpperCase().replace(/\s+/g, '');
  const searchNumbers = searchQuery.replace(/\D/g, '');

  const filteredVehicles = useMemo(() => {
    if (!cleanSearch) return activeParked;
    return activeParked.filter(r => {
      const plateClean = r.plate_number.replace(/\s+/g, '');
      const matchesPlate = plateClean.includes(cleanSearch);
      const matchesNumbers = searchNumbers ? r.plate_numbers_only.includes(searchNumbers) : false;
      return matchesPlate || matchesNumbers;
    });
  }, [activeParked, cleanSearch, searchNumbers]);

  // Cari apakah ada yang sudah pernah keluar dengan nopol yang sama
  const matchedAlreadyExited = useMemo(() => {
    if (!cleanSearch || filteredVehicles.length > 0) return null;
    return alreadyExitedList.find(r => {
      const plateClean = r.plate_number.replace(/\s+/g, '');
      return plateClean.includes(cleanSearch) || (searchNumbers && r.plate_numbers_only === searchNumbers);
    }) || null;
  }, [alreadyExitedList, cleanSearch, searchNumbers, filteredVehicles.length]);

  const handleCheckout = (record: ParkingRecord) => {
    startTransition(async () => {
      const success = await checkoutParkingRecord(record.id, user ? user.name : 'Gate Keluar');
      if (success) {
        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate([60, 40, 60]);
          } catch {
            // vibration
          }
        }
        playCheckoutSound();
        setLastExited(record);
        setScanFeedback(null);
        setSearchQuery('');
        setTimeout(() => {
          searchInputRef.current?.focus();
        }, 50);
      }
    });
  };

  const handleQrScanSuccess = useCallback((decodedText: string) => {
    setShowScannerModal(false);
    playCheckoutSound();

    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([50, 30, 50]);
      } catch {
        // vibration
      }
    }

    const parsed = parseParkingQRPayload(decodedText);
    if (!parsed.valid) {
      setScanFeedback({
        status: 'INVALID',
        message: 'QR Code ini bukan Tiket Parkir ARCI yang valid.',
      });
      return;
    }

    const plate = parsed.plateNumber || '';
    const cleanTargetPlate = plate.replace(/\s+/g, '');
    setSearchQuery(plate);

    const allRecords = recordsRef.current;
    const matched =
      allRecords.find((r) => r.id === parsed.recordId) ||
      allRecords.find((r) => r.plate_number.replace(/\s+/g, '') === cleanTargetPlate);

    if (!matched) {
      setScanFeedback({
        status: 'NOT_FOUND',
        plateNumber: plate,
        message: `QR Valid (${plate}), tetapi data masuk belum tercatat/tersinkron di perangkat ini.`,
      });
      return;
    }

    if (matched.status === 'EXITED') {
      setScanFeedback({
        status: 'ALREADY_EXITED',
        plateNumber: matched.plate_number,
        record: matched,
        message: 'PERHATIAN: Tiket QR ini sudah dipakai keluar sebelumnya!',
      });
      return;
    }

    setScanFeedback({
      status: 'VALID',
      plateNumber: matched.plate_number,
      record: matched,
      message: 'Tiket QR Valid & Terverifikasi Masuk!',
    });
  }, []);

  const getEmergencyFee = (type: VehicleType) => {
    switch (type) {
      case 'motor':
        return settings.bike_fee;
      case 'box':
        return settings.box_fee ?? 30000;
      case 'mobil':
      default:
        return settings.car_fee;
    }
  };

  const handleEmergencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emergencyPlate.trim()) return;

    const fee = getEmergencyFee(emergencyType);
    const created = await emergencyPayAndExit({
      plate_number: emergencyPlate,
      vehicle_type: emergencyType,
      fee: fee,
      payment_method: emergencyPaymentMethod,
      exit_officer: user ? user.name : 'Gate Keluar',
    });

    playCheckoutSound();
    setLastExited(created);
    setEmergencyPlate('');
    setShowEmergencyModal(false);
    setSearchQuery('');
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col pb-24">
      <Navbar
        user={user}
        title="Pintu Keluar (Check-Out)"
        subtitle={`${activeParked.length} Kendaraan Masih di Dalam Area`}
      />

      <main className="flex-1 max-w-xl w-full mx-auto p-4 flex flex-col justify-start">
        {/* Banner Terakhir Keluar */}
        {lastExited && (
          <div className="mb-4 p-4 rounded-2xl bg-amber-950/80 border border-amber-500/40 text-amber-200 shadow-xl flex items-center justify-between animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs text-amber-400 font-semibold uppercase tracking-wider">
                  Berhasil Keluar
                </div>
                <div className="text-xl font-black text-white tracking-wider">
                  {lastExited.plate_number}
                </div>
                <div className="text-[11px] text-amber-300/80">
                  {formatVehicleType(lastExited.vehicle_type)} &bull; Sudah Terverifikasi
                </div>
              </div>
            </div>
            <button
              onClick={() => setLastExited(null)}
              className="p-1 rounded-lg text-amber-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Big Search Box + QR Scan Button */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 shadow-2xl mb-4">
          <label className="block text-xs font-bold text-slate-300 mb-2 uppercase tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Search className="w-4 h-4 text-amber-400" /> Cari Nopol / Scan QR Tiket
            </span>
            <span className="text-[11px] text-slate-400 font-normal">
              Ketik 3–4 digit atau scan
            </span>
          </label>

          <div className="flex gap-2 items-stretch">
            <div className="relative flex-1 min-w-0">
              <Search className="w-5 h-5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value.toUpperCase());
                  if (scanFeedback) setScanFeedback(null);
                }}
                placeholder="Ketik angka / nopol (misal: 1234)"
                autoFocus
                className="w-full pl-11 pr-9 py-3.5 sm:py-4 bg-slate-950 border-2 border-slate-700 rounded-2xl text-lg sm:text-xl font-black tracking-wider text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 transition-all uppercase"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setScanFeedback(null);
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowScannerModal(true)}
              className="px-4 sm:px-5 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 active:scale-95 text-slate-950 font-black text-xs sm:text-sm flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 shadow-lg shadow-amber-500/25 shrink-0 cursor-pointer transition-all"
            >
              <Camera className="w-5 h-5" />
              <span>SCAN QR</span>
            </button>
          </div>
        </div>

        {/* QR Scan Validation Result Card */}
        {scanFeedback && (
          <div
            className={`mb-4 p-4 rounded-2xl border-2 shadow-xl animate-in fade-in slide-in-from-top-2 duration-150 ${
              scanFeedback.status === 'VALID'
                ? 'bg-emerald-950/90 border-emerald-500 text-emerald-100'
                : scanFeedback.status === 'NOT_FOUND'
                ? 'bg-amber-950/80 border-amber-500 text-amber-100'
                : 'bg-red-950/90 border-red-500 text-red-100'
            }`}
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 font-black text-sm">
                {scanFeedback.status === 'VALID' ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                )}
                <span>{scanFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setScanFeedback(null)}
                className="p-1 rounded-lg text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {scanFeedback.record && scanFeedback.status === 'VALID' && (
              <div className="mt-2 pt-2 border-t border-emerald-500/30 flex items-center justify-between gap-3">
                <div>
                  <div className="text-2xl font-black text-white tracking-wider">
                    {scanFeedback.record.plate_number}
                  </div>
                  <div className="text-xs text-emerald-200/90">
                    {formatVehicleType(scanFeedback.record.vehicle_type)} &bull; Lunas {formatIDR(scanFeedback.record.fee)} ({scanFeedback.record.payment_method || 'CASH'})
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleCheckout(scanFeedback.record!)}
                  className="px-4 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-lg shrink-0 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>IZINKAN KELUAR</span>
                </button>
              </div>
            )}

            {scanFeedback.record && scanFeedback.status === 'ALREADY_EXITED' && (
              <div className="mt-1 text-xs text-red-200/90">
                Plat <strong>{scanFeedback.record.plate_number}</strong> sudah keluar pada{' '}
                {formatDateTime(scanFeedback.record.exit_time || 0)} ({scanFeedback.record.exit_officer || 'Gate Keluar'}).
              </div>
            )}

            {scanFeedback.status === 'NOT_FOUND' && scanFeedback.plateNumber && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmergencyPlate(scanFeedback.plateNumber || '');
                    setShowEmergencyModal(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Tagih {scanFeedback.plateNumber} di Pintu Keluar</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Results List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400 px-1">
            <span>
              Hasil: {filteredVehicles.length} Kendaraan Aktif
            </span>
            <button
              onClick={() => setShowEmergencyModal(true)}
              className="text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" /> Tagih di Pintu Keluar
            </button>
          </div>

          {filteredVehicles.length === 0 ? (
            <div className="space-y-3">
              {/* Peringatan jika kendaraan sudah pernah keluar sebelumnya */}
              {matchedAlreadyExited && (
                <div className="bg-red-950/80 border-2 border-red-500/50 rounded-2xl p-4 text-xs text-red-200 shadow-xl">
                  <div className="flex items-center gap-2 text-red-400 font-bold mb-1.5 text-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>Perhatian: Plat Ini Sudah Berstatus KELUAR!</span>
                  </div>
                  <div className="text-lg font-black text-white tracking-wider mb-1">
                    {matchedAlreadyExited.plate_number} ({formatVehicleType(matchedAlreadyExited.vehicle_type)})
                  </div>
                  <div className="text-[11px] text-red-300/90 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Tercatat keluar: {formatDateTime(matchedAlreadyExited.exit_time || 0)} oleh {matchedAlreadyExited.exit_officer || 'Gate Keluar'}
                  </div>
                </div>
              )}

              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-8 text-center">
                <AlertTriangle className="w-10 h-10 text-amber-400/80 mx-auto mb-3" />
                <div className="text-base font-bold text-white mb-1">
                  {searchQuery ? `Plat "${searchQuery}" Belum Tercatat Masuk` : 'Tidak Ada Kendaraan Sedang Parkir'}
                </div>
                <p className="text-xs text-slate-400 max-w-sm mx-auto mb-4">
                  Pastikan angka nopol sudah sesuai. Jika pengendara menerobos pintu masuk atau belum tercatat, gunakan tombol di bawah untuk tagih langsung di pintu keluar.
                </p>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmergencyPlate(searchQuery);
                      setShowEmergencyModal(true);
                    }}
                    className="px-5 py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-slate-950 font-black text-xs inline-flex items-center gap-2 shadow-lg shadow-amber-600/30 active:scale-95 transition-all cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" /> Tagih {searchQuery} di Pintu Keluar
                  </button>
                )}
              </div>
            </div>
          ) : (
            filteredVehicles.slice(0, 20).map((record) => (
              <div
                key={record.id}
                className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 shadow-xl flex items-center justify-between gap-3 transition-all"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xl font-black text-white tracking-wider">
                      {record.plate_number}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 ${
                        record.vehicle_type === 'mobil'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : record.vehicle_type === 'motor'
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {record.vehicle_type === 'mobil' && <Car className="w-3 h-3" />}
                      {record.vehicle_type === 'motor' && <Bike className="w-3 h-3" />}
                      {(record.vehicle_type === 'box' || (record.vehicle_type as string) === 'foodtruck') && <Truck className="w-3 h-3" />}
                      {formatVehicleType(record.vehicle_type)}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap">
                    <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Lunas {formatIDR(record.fee)}
                    </span>
                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      record.payment_method === 'QRIS'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}>
                      {record.payment_method === 'QRIS' ? <QrCode className="w-3 h-3" /> : <Banknote className="w-3 h-3" />}
                      {record.payment_method === 'QRIS' ? 'QRIS' : 'TUNAI'}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Masuk: {formatDateTime(record.entry_time)}
                    </span>
                    <span className="text-slate-500">
                      Oleh: {record.entry_officer}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleCheckout(record)}
                  className="px-4 py-3 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 active:scale-95 rounded-xl text-slate-950 font-black text-xs sm:text-sm tracking-wide transition-all shadow-lg shadow-amber-500/20 shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" />
                  <span>KELUAR</span>
                </button>
              </div>
            ))
          )}
        </div>
      </main>

      {/* Emergency Payment Modal */}
      {showEmergencyModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-400" /> Tagih di Pintu Keluar
              </h3>
              <button
                onClick={() => setShowEmergencyModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-4">
              Gunakan jika kendaraan belum tercatat saat masuk (misal menerobos atau nopol salah input). Transaksi akan langsung tercatat lunas dan keluar.
            </p>

            <form onSubmit={handleEmergencySubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nomor Polisi
                </label>
                <input
                  type="text"
                  value={emergencyPlate}
                  onChange={(e) => setEmergencyPlate(e.target.value.toUpperCase())}
                  placeholder="B 1234 ABC"
                  required
                  className="w-full py-3 px-4 bg-slate-950 border border-slate-700 rounded-xl text-lg font-bold text-white uppercase focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Metode Pembayaran
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEmergencyPaymentMethod('CASH')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                      emergencyPaymentMethod === 'CASH'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <Banknote className="w-4 h-4" /> Tunai
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmergencyPaymentMethod('QRIS')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                      emergencyPaymentMethod === 'QRIS'
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <QrCode className="w-4 h-4" /> QRIS
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Jenis Kendaraan
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setEmergencyType('mobil')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      emergencyType === 'mobil'
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Car className="w-4 h-4 shrink-0" />
                    <span>Mobil ({formatIDR(settings.car_fee)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmergencyType('motor')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      emergencyType === 'motor'
                        ? 'bg-blue-600 text-white shadow-md'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Bike className="w-4 h-4 shrink-0" />
                    <span>Motor ({formatIDR(settings.bike_fee)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmergencyType('box')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      emergencyType === 'box'
                        ? 'bg-amber-600 text-white shadow-md'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Truck className="w-4 h-4 shrink-0" />
                    <span>Box / Food Truck ({formatIDR(settings.box_fee ?? 30000)})</span>
                  </button>
                </div>
              </div>

              {/* Tampilan QRIS jika metode QRIS dipilih */}
              {emergencyPaymentMethod === 'QRIS' && (
                <div className="p-3 rounded-2xl bg-sky-950/50 border border-sky-500/40 flex flex-col items-center text-center animate-in fade-in duration-150">
                  <div className="flex items-center justify-between w-full mb-2">
                    <span className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                      <QrCode className="w-4 h-4" /> QRIS OEMAH JUARE CCM
                    </span>
                    <span className="text-xs font-black text-white">
                      Tagihan: {formatIDR(getEmergencyFee(emergencyType))}
                    </span>
                  </div>
                  <div className="bg-white p-2 rounded-xl shadow-lg">
                    <img src="/qris.jpg?v=2" alt="QRIS OEMAH JUARE CCM" className="w-40 h-auto rounded-lg object-contain" />
                  </div>
                  <p className="text-[10px] text-sky-200/80 mt-2">
                    Arahkan layar HP ke pengendara untuk di-scan via GoPay, BCA, OVO, Dana, dll.
                  </p>
                </div>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowEmergencyModal(false)}
                  className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20"
                >
                  Bayar & Izinkan Keluar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Ticket Scanner Modal */}
      <QrScannerModal
        open={showScannerModal}
        onClose={() => setShowScannerModal(false)}
        onScanSuccess={handleQrScanSuccess}
      />
    </div>
  );
}
