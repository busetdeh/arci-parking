'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import {
  getSession,
  subscribeSettings,
  subscribeParkings,
  updateSettings,
  calculateSummaryStats,
  exportParkingsToCSV,
  subscribeActivityLogs,
  deriveActivityLogsFromParkings,
  exportLogsToCSV,
  formatIDR,
  formatDateTime,
  formatVehicleType,
  DEFAULT_SETTINGS,
  SCHEDULED_EVENT_SWITCH_AT,
  getLocalUsers,
  saveLocalUsers,
} from '@/lib/storage';
import { UserAccount, ParkingRecord, ParkingSettings, ActivityLog, ActionType, VehicleType } from '@/lib/types';
import {
  DollarSign,
  Car,
  Bike,
  Truck,
  LogOut,
  Download,
  Settings,
  Users,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  PlusCircle,
  Save,
  Key,
  ShieldCheck,
  Building2,
  Activity,
  AlertTriangle,
  QrCode,
  Banknote,
} from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserAccount | null>(null);
  const [settings, setSettings] = useState<ParkingSettings>(DEFAULT_SETTINGS);
  const [records, setRecords] = useState<ParkingRecord[]>([]);
  const [userList, setUserList] = useState<UserAccount[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  // Tab navigation
  const [activeTab, setActiveTab] = useState<'overview' | 'transactions' | 'logs' | 'settings' | 'users'>('overview');

  // Filter & Search Transaksi + Pagination
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PARKED' | 'EXITED'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | VehicleType>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'CASH' | 'QRIS'>('ALL');
  const [visibleTxCount, setVisibleTxCount] = useState<number>(100);

  // Filter & Search Logs + Pagination
  const [logOfficerFilter, setLogOfficerFilter] = useState<string>('ALL');
  const [logActionFilter, setLogActionFilter] = useState<string>('ALL');
  const [logSearch, setLogSearch] = useState<string>('');
  const [visibleLogCount, setVisibleLogCount] = useState<number>(100);

  // Dynamic fee form states
  const [eventNameInput, setEventNameInput] = useState('');
  const [carFeeInput, setCarFeeInput] = useState<number>(5000);
  const [bikeFeeInput, setBikeFeeInput] = useState<number>(3000);
  const [boxFeeInput, setBoxFeeInput] = useState<number>(25000);
  const [settingsSaved, setSettingsSaved] = useState(false);

  // New user form state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'checkin_car' | 'checkin_bike' | 'checkout' | 'admin'>('checkin_car');

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.push('/');
      return;
    }
    setUser(session);
    setUserList(getLocalUsers());
  }, [router]);

  useEffect(() => {
    const unsubSettings = subscribeSettings((s) => {
      setSettings(s);
      setEventNameInput(s.event_name);
      setCarFeeInput(s.car_fee);
      setBikeFeeInput(s.bike_fee);
      setBoxFeeInput(s.box_fee ?? 30000);
    });

    const unsubParkings = subscribeParkings((all) => setRecords(all));
    const unsubLogs = subscribeActivityLogs((allLogs) => setLogs(allLogs));

    return () => {
      unsubSettings();
      unsubParkings();
      unsubLogs();
    };
  }, []);

  const stats = useMemo(() => calculateSummaryStats(records), [records]);

  // Breakdown Uang per Petugas Masuk untuk rekonsiliasi kas (memoized)
  const officerBreakdown = useMemo(() => {
    const map: Record<string, { count: number; total: number; cash: number; qris: number; mobil: number; motor: number; box: number }> = {};
    for (const r of records) {
      const officer = r.entry_officer || 'Tidak Diketahui';
      if (!map[officer]) {
        map[officer] = { count: 0, total: 0, cash: 0, qris: 0, mobil: 0, motor: 0, box: 0 };
      }
      const fee = r.fee || 0;
      map[officer].count++;
      map[officer].total += fee;
      if (r.payment_method === 'QRIS') {
        map[officer].qris += fee;
      } else {
        map[officer].cash += fee;
      }
      if (r.vehicle_type === 'mobil') map[officer].mobil++;
      if (r.vehicle_type === 'motor') map[officer].motor++;
      if (r.vehicle_type === 'box' || (r.vehicle_type as string) === 'foodtruck') map[officer].box++;
    }
    return map;
  }, [records]);

  // Filtered transactions (memoized)
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && r.vehicle_type !== typeFilter) return false;
      if (paymentFilter !== 'ALL') {
        const method = r.payment_method || 'CASH';
        if (method !== paymentFilter) return false;
      }
      if (searchFilter) {
        const q = searchFilter.trim().toUpperCase().replace(/\s+/g, '');
        const plate = r.plate_number.replace(/\s+/g, '');
        return plate.includes(q) || r.plate_numbers_only.includes(q) || r.entry_officer.toUpperCase().includes(q);
      }
      return true;
    });
  }, [records, statusFilter, typeFilter, paymentFilter, searchFilter]);

  // Gabungkan log login/server dengan log transaksi yang diturunkan langsung dari parkings (hemat 50% write Firestore)
  const mergedLogs = useMemo(() => {
    const derived = deriveActivityLogsFromParkings(records);
    const loginAndManualLogs = logs.filter((l) => l.action_type === 'LOGIN');
    const combined = [...derived, ...loginAndManualLogs];
    combined.sort((a, b) => b.timestamp - a.timestamp);
    return combined;
  }, [records, logs]);

  const filteredLogs = useMemo(() => {
    return mergedLogs.filter((log) => {
      if (logOfficerFilter !== 'ALL' && log.officer_name !== logOfficerFilter) return false;
      if (logActionFilter !== 'ALL' && log.action_type !== logActionFilter) return false;
      if (logSearch) {
        const q = logSearch.trim().toLowerCase();
        const desc = log.description.toLowerCase();
        const officer = log.officer_name.toLowerCase();
        const plate = (log.plate_number || '').toLowerCase();
        return desc.includes(q) || officer.includes(q) || plate.includes(q);
      }
      return true;
    });
  }, [mergedLogs, logOfficerFilter, logActionFilter, logSearch]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      event_name: eventNameInput,
      car_fee: Number(carFeeInput),
      bike_fee: Number(bikeFeeInput),
      box_fee: Number(boxFeeInput),
    });
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 3000);
  };

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword.trim() || !newName.trim()) return;

    const newUser: UserAccount = {
      id: 'u_' + Date.now(),
      username: newUsername.trim().toLowerCase(),
      password: newPassword.trim(),
      name: newName.trim(),
      role: newRole,
    };

    const updated = [...userList, newUser];
    setUserList(updated);
    saveLocalUsers(updated);

    setNewUsername('');
    setNewPassword('');
    setNewName('');
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col pb-20">
      <Navbar
        user={user}
        title="Admin & Koordinator"
        subtitle={settings.event_name}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-6">
        {/* Top Header & Export Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
              <Building2 className="w-6 h-6 text-emerald-400" />
              <span>Dashboard Rekap Parkir</span>
            </h2>
            <p className="text-xs text-slate-400">
              Monitoring pendapatan, kapasitas kendaraan, dan audit kas secara langsung (*real-time*)
            </p>
          </div>

          <button
            type="button"
            onClick={() => exportParkingsToCSV(records, settings.event_name)}
            className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>EXPORT REKAP (CSV / EXCEL)</span>
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-slate-800 pb-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            Ringkasan & Kas
          </button>
          <button
            onClick={() => setActiveTab('transactions')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'transactions'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            Semua Transaksi ({records.length})
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'logs'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Log Aktivitas Petugas</span>
            <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-slate-950/60 text-slate-300">
              {mergedLogs.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            Pengaturan Tarif
          </button>
          <button
            onClick={() => setActiveTab('users')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'users'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            Akun Petugas ({userList.length})
          </button>
        </div>

        {/* ================= TAB 1: OVERVIEW & CASH METRICS ================= */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Stat Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* Total Pendapatan */}
              <div className="col-span-2 lg:col-span-1 bg-gradient-to-br from-emerald-950/80 to-slate-900 border border-emerald-500/30 rounded-3xl p-5 shadow-xl">
                <div className="flex items-center justify-between text-emerald-400 text-xs font-semibold mb-2">
                  <span className="uppercase tracking-wider">Total Pendapatan</span>
                  <DollarSign className="w-4 h-4" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white mb-2">
                  {formatIDR(stats.totalRevenue)}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-300 pt-2 border-t border-emerald-500/20">
                  <span className="text-amber-300 font-bold">Tunai: {formatIDR(stats.cashRevenue)}</span>
                  <span className="text-sky-300 font-bold">QRIS: {formatIDR(stats.qrisRevenue)}</span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                  <span>Mobil: {formatIDR(stats.carRevenue)}</span>
                  <span>Motor: {formatIDR(stats.bikeRevenue)}</span>
                  <span>Box/Food Truck: {formatIDR(stats.boxRevenue)}</span>
                </div>
              </div>

              {/* Sedang Parkir */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
                <div className="flex items-center justify-between text-blue-400 text-xs font-semibold mb-2">
                  <span className="uppercase tracking-wider">Sedang Parkir</span>
                  <Car className="w-4 h-4" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white mb-2">
                  {stats.totalParked}
                </div>
                <div className="text-[11px] text-slate-400">
                  Kendaraan aktif di dalam area
                </div>
              </div>

              {/* Sudah Keluar */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
                <div className="flex items-center justify-between text-amber-400 text-xs font-semibold mb-2">
                  <span className="uppercase tracking-wider">Sudah Keluar</span>
                  <LogOut className="w-4 h-4" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white mb-2">
                  {stats.totalExited}
                </div>
                <div className="text-[11px] text-slate-400">
                  Terverifikasi di gate keluar
                </div>
              </div>

              {/* Total Transaksi Masuk */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
                <div className="flex items-center justify-between text-purple-400 text-xs font-semibold mb-2">
                  <span className="uppercase tracking-wider">Total Kendaraan</span>
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white mb-2">
                  {stats.totalVehicles}
                </div>
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  Mobil ({stats.carCount}) &bull; Motor ({stats.bikeCount}) &bull; Box/Food Truck ({stats.boxCount})
                </div>
              </div>
            </div>

            {/* Rekap Setoran Kas per Petugas Masuk (Sangat Penting untuk Koordinator) */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl">
              <h3 className="text-sm font-bold text-white mb-1 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-amber-400" />
                  Rekap Setoran Kas per Petugas (Tunai Fisik vs QRIS)
                </span>
              </h3>
              <p className="text-xs text-slate-400 mb-4">
                <strong className="text-amber-300">Catatan:</strong> Petugas hanya menyetor <strong className="text-amber-300">Uang Fisik (Tunai)</strong>. Pembayaran QRIS langsung masuk ke rekening OEMAH JUARE CCM.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Object.entries(officerBreakdown).map(([officerName, data]) => (
                  <div
                    key={officerName}
                    className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800/80 hover:border-slate-700 transition-all"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-white text-sm">{officerName}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-medium">
                        {data.count} unit
                      </span>
                    </div>

                    {/* Setoran Tunai Fisik di Kantong */}
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 mb-2">
                      <div className="text-[10px] uppercase font-bold text-amber-400 flex items-center gap-1 mb-0.5">
                        <Banknote className="w-3.5 h-3.5" /> Setoran Kas Fisik (Di Kantong)
                      </div>
                      <div className="text-lg font-black text-amber-300">
                        {formatIDR(data.cash)}
                      </div>
                    </div>

                    {/* Pembayaran QRIS */}
                    <div className="flex items-center justify-between text-xs mb-2 px-1">
                      <span className="flex items-center gap-1 text-[11px] text-slate-400">
                        <QrCode className="w-3 h-3 text-sky-400" /> Non-Tunai (QRIS):
                      </span>
                      <span className="font-bold text-sky-400">{formatIDR(data.qris)}</span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800">
                      <span>Mobil: {data.mobil}</span>
                      <span>Motor: {data.motor}</span>
                      <span>Box/Food Truck: {data.box || 0}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 2: TRANSAKSI LENGKAP ================= */}
        {activeTab === 'transactions' && (
          <div className="space-y-4">
            {/* Filter Bar */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-center justify-between">
              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Cari nopol atau nama petugas..."
                  className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto">
                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                  <Filter className="w-3.5 h-3.5 text-slate-500 ml-1.5" />
                  <button
                    onClick={() => setStatusFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${statusFilter === 'ALL' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
                  >
                    Semua
                  </button>
                  <button
                    onClick={() => setStatusFilter('PARKED')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${statusFilter === 'PARKED' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
                  >
                    Parkir
                  </button>
                  <button
                    onClick={() => setStatusFilter('EXITED')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${statusFilter === 'EXITED' ? 'bg-amber-600 text-white' : 'text-slate-400'}`}
                  >
                    Keluar
                  </button>
                </div>

                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                  <button
                    onClick={() => setTypeFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${typeFilter === 'ALL' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
                  >
                    Semua Tipe
                  </button>
                  <button
                    onClick={() => setTypeFilter('mobil')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${typeFilter === 'mobil' ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                  >
                    Mobil
                  </button>
                  <button
                    onClick={() => setTypeFilter('motor')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${typeFilter === 'motor' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
                  >
                    Motor
                  </button>
                  <button
                    onClick={() => setTypeFilter('box')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${typeFilter === 'box' ? 'bg-amber-600 text-white' : 'text-slate-400'}`}
                  >
                    Box / Food Truck
                  </button>
                </div>

                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                  <button
                    onClick={() => setPaymentFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${paymentFilter === 'ALL' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
                  >
                    Semua Bayar
                  </button>
                  <button
                    onClick={() => setPaymentFilter('CASH')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${paymentFilter === 'CASH' ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                  >
                    Tunai
                  </button>
                  <button
                    onClick={() => setPaymentFilter('QRIS')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${paymentFilter === 'QRIS' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}
                  >
                    QRIS
                  </button>
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-800">
                    <tr>
                      <th className="py-3.5 px-4">Plat Nomor</th>
                      <th className="py-3.5 px-4">Tipe</th>
                      <th className="py-3.5 px-4">Metode</th>
                      <th className="py-3.5 px-4">Tarif</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Waktu Masuk</th>
                      <th className="py-3.5 px-4">Waktu Keluar</th>
                      <th className="py-3.5 px-4">Petugas Masuk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium">
                    {filteredRecords.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-500">
                          Tidak ada data transaksi yang cocok.
                        </td>
                      </tr>
                    ) : (
                      filteredRecords.slice(0, visibleTxCount).map((r) => (
                        <tr key={r.id} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3.5 px-4 font-bold text-white tracking-wider">
                            {r.plate_number}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                                r.vehicle_type === 'mobil'
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : r.vehicle_type === 'motor'
                                  ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              }`}
                            >
                              {r.vehicle_type === 'mobil' && <Car className="w-3 h-3" />}
                              {r.vehicle_type === 'motor' && <Bike className="w-3 h-3" />}
                              {(r.vehicle_type === 'box' || (r.vehicle_type as string) === 'foodtruck') && <Truck className="w-3 h-3" />}
                              {formatVehicleType(r.vehicle_type)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                                r.payment_method === 'QRIS'
                                  ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                                  : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              }`}
                            >
                              {r.payment_method === 'QRIS' ? <QrCode className="w-3 h-3" /> : <Banknote className="w-3 h-3" />}
                              {r.payment_method === 'QRIS' ? 'QRIS' : 'TUNAI'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-emerald-400 font-bold">
                            {formatIDR(r.fee)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                                r.status === 'PARKED'
                                  ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              }`}
                            >
                              {r.status === 'PARKED' ? 'Sedang Parkir' : 'Sudah Keluar'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-300">
                            {formatDateTime(r.entry_time)}
                          </td>
                          <td className="py-3.5 px-4 text-slate-400">
                            {r.exit_time ? formatDateTime(r.exit_time) : '-'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-400">
                            {r.entry_officer}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {filteredRecords.length > visibleTxCount && (
                <div className="p-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 bg-slate-950/60">
                  <span>
                    Menampilkan {Math.min(visibleTxCount, filteredRecords.length)} dari {filteredRecords.length} transaksi
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleTxCount((prev) => prev + 100)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                  >
                    Muat 100 Lagi
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: LOG AKTIVITAS PETUGAS ================= */}
        {activeTab === 'logs' && (
          <div className="space-y-4">
            {/* Header & Export Button for Logs */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  Audit Trail & Log Aktivitas Lapangan
                </h3>
                <p className="text-xs text-slate-400">
                  Riwayat setiap tindakan petugas (Check-In masuk, Check-Out keluar, Tagihan darurat, dan Login)
                </p>
              </div>

              <button
                type="button"
                onClick={() => exportLogsToCSV(mergedLogs, settings.event_name)}
                className="py-2 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 border border-slate-700 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export Log (CSV)</span>
              </button>
            </div>

            {/* Filter Controls for Logs */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-center justify-between">
              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Cari nopol, nama petugas, aksi..."
                  className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto">
                {/* Filter Petugas */}
                <select
                  value={logOfficerFilter}
                  onChange={(e) => setLogOfficerFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                >
                  <option value="ALL">Semua Petugas</option>
                  {Array.from(new Set(mergedLogs.map((l) => l.officer_name).concat(userList.map((u) => u.name)))).map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>

                {/* Filter Action Type */}
                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                  <button
                    onClick={() => setLogActionFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${logActionFilter === 'ALL' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
                  >
                    Semua
                  </button>
                  <button
                    onClick={() => setLogActionFilter('CHECK_IN')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${logActionFilter === 'CHECK_IN' ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                  >
                    Masuk
                  </button>
                  <button
                    onClick={() => setLogActionFilter('CHECK_OUT')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${logActionFilter === 'CHECK_OUT' ? 'bg-amber-600 text-white' : 'text-slate-400'}`}
                  >
                    Keluar
                  </button>
                  <button
                    onClick={() => setLogActionFilter('EMERGENCY_EXIT')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${logActionFilter === 'EMERGENCY_EXIT' ? 'bg-red-600 text-white' : 'text-slate-400'}`}
                  >
                    Darurat
                  </button>
                  <button
                    onClick={() => setLogActionFilter('LOGIN')}
                    className={`px-2.5 py-1 rounded-lg font-medium ${logActionFilter === 'LOGIN' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
                  >
                    Login
                  </button>
                </div>
              </div>
            </div>

            {/* Log Feed List (Memoized + Paginated untuk 13k+ data) */}
            <div className="space-y-2">
              {filteredLogs.length === 0 ? (
                <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-8 text-center text-slate-500 text-xs">
                  Belum ada log aktivitas yang sesuai dengan filter.
                </div>
              ) : (
                <>
                  {filteredLogs.slice(0, visibleLogCount).map((log) => {
                    let badgeClass = 'bg-slate-800 text-slate-300 border-slate-700';
                    let icon = <Activity className="w-3.5 h-3.5" />;
                    let label = 'Aktivitas';

                    if (log.action_type === 'CHECK_IN') {
                      badgeClass = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
                      icon = log.vehicle_type === 'mobil' ? <Car className="w-3.5 h-3.5" /> : <Bike className="w-3.5 h-3.5" />;
                      label = 'Check-In Masuk';
                    } else if (log.action_type === 'CHECK_OUT') {
                      badgeClass = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
                      icon = <LogOut className="w-3.5 h-3.5" />;
                      label = 'Check-Out Keluar';
                    } else if (log.action_type === 'EMERGENCY_EXIT') {
                      badgeClass = 'bg-red-500/10 text-red-400 border-red-500/20';
                      icon = <AlertTriangle className="w-3.5 h-3.5" />;
                      label = 'Tagih di Pintu Keluar';
                    } else if (log.action_type === 'LOGIN') {
                      badgeClass = 'bg-blue-500/10 text-blue-400 border-blue-500/20';
                      icon = <Key className="w-3.5 h-3.5" />;
                      label = 'Petugas Login';
                    }

                    return (
                      <div
                        key={log.id}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-start sm:items-center gap-3">
                          <div className={`p-2 rounded-xl border ${badgeClass} shrink-0`}>
                            {icon}
                          </div>

                          <div>
                            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                              <span className="font-bold text-white text-sm">
                                {log.officer_name}
                              </span>
                              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badgeClass}`}>
                                {label}
                              </span>
                              <span className="text-[10px] text-slate-500 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatDateTime(log.timestamp)}
                              </span>
                            </div>

                            <p className="text-slate-300 font-medium">
                              {log.description}
                            </p>
                          </div>
                        </div>

                        {/* Extra info (Plat / Nominal) */}
                        {(log.plate_number || log.amount) && (
                          <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 border-slate-800/80 pt-2 sm:pt-0 shrink-0">
                            {log.plate_number && (
                              <span className="text-xs font-bold text-white tracking-wider px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
                                {log.plate_number}
                              </span>
                            )}
                            {log.amount ? (
                              <div className="flex items-center gap-1 mt-0.5">
                                <span className="text-xs font-black text-emerald-400">
                                  {formatIDR(log.amount)}
                                </span>
                                {log.payment_method && (
                                  <span className={`text-[9px] px-1.5 py-0.2 rounded font-bold ${
                                    log.payment_method === 'QRIS' ? 'bg-sky-500/20 text-sky-300' : 'bg-emerald-500/20 text-emerald-300'
                                  }`}>
                                    {log.payment_method}
                                  </span>
                                )}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {filteredLogs.length > visibleLogCount && (
                    <div className="p-4 rounded-2xl border border-slate-800 flex items-center justify-between text-xs text-slate-400 bg-slate-900">
                      <span>
                        Menampilkan {Math.min(visibleLogCount, filteredLogs.length)} dari {filteredLogs.length} log
                      </span>
                      <button
                        type="button"
                        onClick={() => setVisibleLogCount((prev) => prev + 100)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                      >
                        Muat 100 Log Lagi
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 4: PENGATURAN TARIF ================= */}
        {activeTab === 'settings' && (
          <div className="max-w-xl mx-auto w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
            <h3 className="text-base font-bold text-white mb-2 flex items-center gap-2">
              <Settings className="w-5 h-5 text-emerald-400" /> Pengaturan Tarif Flat Dinamis
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Perubahan tarif akan langsung berlaku secara *real-time* di seluruh HP petugas check-in.
            </p>

            {/* Info Jadwal Otomatis 5 Des 2026 01:00 WIB */}
            <div className="mb-5 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-amber-300">
                  {Date.now() < SCHEDULED_EVENT_SWITCH_AT
                    ? 'Jadwal Tarif Otomatis Aktif (5 Des 2026, 01:00 WIB)'
                    : 'Jadwal Tarif Otomatis 5 Des 2026 (01:00 WIB) Telah Aktif'}
                </div>
                <p className="text-[11px] text-amber-200/80 mt-0.5">
                  Mulai <strong>5 Des 2026 pukul 01:00 WIB</strong>, tarif otomatis berubah ke{' '}
                  <strong>Mobil Rp 20.000</strong>, <strong>Motor Rp 10.000</strong>, dan{' '}
                  <strong>Mobil Box / Food Truck Rp 25.000</strong>. Anda tetap bisa mengubah tarif kapan saja lewat tombol simpan di bawah.
                </p>
              </div>
            </div>

            {settingsSaved && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Pengaturan berhasil disimpan dan di-broadcast!
              </div>
            )}

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Nama Acara / Konser
                </label>
                <input
                  type="text"
                  value={eventNameInput}
                  onChange={(e) => setEventNameInput(e.target.value)}
                  placeholder="Contoh: Konser Musik Rock 2026"
                  required
                  className="w-full py-3 px-4 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-emerald-400" /> Tarif Flat Mobil (Rp)
                </label>
                <input
                  type="number"
                  value={carFeeInput}
                  onChange={(e) => setCarFeeInput(Number(e.target.value))}
                  min={0}
                  step={1000}
                  required
                  className="w-full py-3 px-4 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                  <Bike className="w-4 h-4 text-blue-400" /> Tarif Flat Motor (Rp)
                </label>
                <input
                  type="number"
                  value={bikeFeeInput}
                  onChange={(e) => setBikeFeeInput(Number(e.target.value))}
                  min={0}
                  step={1000}
                  required
                  className="w-full py-3 px-4 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-amber-400" /> Tarif Flat Mobil Box / Food Truck (Rp)
                </label>
                <input
                  type="number"
                  value={boxFeeInput}
                  onChange={(e) => setBoxFeeInput(Number(e.target.value))}
                  min={0}
                  step={1000}
                  required
                  className="w-full py-3 px-4 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500 font-mono font-bold"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-98 rounded-xl text-white font-bold text-sm transition-all shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Simpan & Broadcast Tarif</span>
              </button>
            </form>
          </div>
        )}

        {/* ================= TAB 4: MANAJEMEN AKUN PETUGAS ================= */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Form Tambah Petugas */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
                <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-emerald-400" /> Tambah Akun Petugas
                </h3>

                <form onSubmit={handleAddUser} className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Nama Petugas / Gate
                    </label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Contoh: Gate Mobil 11"
                      required
                      className="w-full py-2.5 px-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Username
                    </label>
                    <input
                      type="text"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="Contoh: mobil11"
                      required
                      className="w-full py-2.5 px-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Password
                    </label>
                    <input
                      type="text"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Contoh: 123"
                      required
                      className="w-full py-2.5 px-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Role / Posisi
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as any)}
                      className="w-full py-2.5 px-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="checkin_car">Check-In Mobil (Masuk)</option>
                      <option value="checkin_bike">Check-In Motor (Masuk)</option>
                      <option value="checkout">Check-Out (Keluar)</option>
                      <option value="admin">Admin / Koordinator</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-white font-bold text-xs transition-all shadow-md cursor-pointer"
                  >
                    Simpan Akun
                  </button>
                </form>
              </div>

              {/* Daftar Akun */}
              <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
                <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-400" /> Daftar Petugas Terdaftar ({userList.length})
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[460px] overflow-y-auto pr-1">
                  {userList.map((u) => (
                    <div
                      key={u.id}
                      className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800/80 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-white">{u.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          User: <span className="text-emerald-400">{u.username}</span> | Pass: <span className="text-amber-400">{u.password}</span>
                        </div>
                      </div>

                      <div>
                        {u.role === 'checkin_car' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                            Mobil
                          </span>
                        )}
                        {u.role === 'checkin_bike' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                            Motor
                          </span>
                        )}
                        {u.role === 'checkout' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Keluar
                          </span>
                        )}
                        {u.role === 'admin' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">
                            Admin
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
