export { isFirebaseConfigured } from './firebase';
import {
  collection,
  doc,
  setDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  updateDoc,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { UserAccount, ParkingRecord, ParkingSettings, SummaryStats, VehicleType, ActivityLog, ActionType, PaymentMethod } from './types';

export const DEFAULT_USERS: UserAccount[] = [
  { id: 'u-admin', username: 'admin', password: '123', name: 'Koordinator Parkir', role: 'admin' },
  { id: 'u-m1', username: 'mobil1', password: '123', name: 'Gate Mobil 1', role: 'checkin_car' },
  { id: 'u-m2', username: 'mobil2', password: '123', name: 'Gate Mobil 2', role: 'checkin_car' },
  { id: 'u-m3', username: 'mobil3', password: '123', name: 'Gate Mobil 3', role: 'checkin_car' },
  { id: 'u-m4', username: 'mobil4', password: '123', name: 'Gate Mobil 4', role: 'checkin_car' },
  { id: 'u-m5', username: 'mobil5', password: '123', name: 'Gate Mobil 5', role: 'checkin_car' },
  { id: 'u-m6', username: 'mobil6', password: '123', name: 'Gate Mobil 6', role: 'checkin_car' },
  { id: 'u-m7', username: 'mobil7', password: '123', name: 'Gate Mobil 7', role: 'checkin_car' },
  { id: 'u-m8', username: 'mobil8', password: '123', name: 'Gate Mobil 8', role: 'checkin_car' },
  { id: 'u-m9', username: 'mobil9', password: '123', name: 'Gate Mobil 9', role: 'checkin_car' },
  { id: 'u-m10', username: 'mobil10', password: '123', name: 'Gate Mobil 10', role: 'checkin_car' },
  { id: 'u-b1', username: 'motor1', password: '123', name: 'Gate Motor 1', role: 'checkin_bike' },
  { id: 'u-b2', username: 'motor2', password: '123', name: 'Gate Motor 2', role: 'checkin_bike' },
  { id: 'u-b3', username: 'motor3', password: '123', name: 'Gate Motor 3', role: 'checkin_bike' },
  { id: 'u-b4', username: 'motor4', password: '123', name: 'Gate Motor 4', role: 'checkin_bike' },
  { id: 'u-b5', username: 'motor5', password: '123', name: 'Gate Motor 5', role: 'checkin_bike' },
  { id: 'u-b6', username: 'motor6', password: '123', name: 'Gate Motor 6', role: 'checkin_bike' },
  { id: 'u-b7', username: 'motor7', password: '123', name: 'Gate Motor 7', role: 'checkin_bike' },
  { id: 'u-b8', username: 'motor8', password: '123', name: 'Gate Motor 8', role: 'checkin_bike' },
  { id: 'u-b9', username: 'motor9', password: '123', name: 'Gate Motor 9', role: 'checkin_bike' },
  { id: 'u-b10', username: 'motor10', password: '123', name: 'Gate Motor 10', role: 'checkin_bike' },
  { id: 'u-k1', username: 'keluar1', password: '123', name: 'Gate Keluar 1', role: 'checkout' },
  { id: 'u-k2', username: 'keluar2', password: '123', name: 'Gate Keluar 2', role: 'checkout' },
];

export const DEFAULT_SETTINGS: ParkingSettings = {
  car_fee: 5000,
  bike_fee: 3000,
  box_fee: 25000,
  event_name: 'Konser Musik 2026',
  updated_at: 1796264116929,
};

// Jadwal pengembalian tarif otomatis: 5 Desember 2026 pukul 01:00 WIB (+07:00)
export const SCHEDULED_EVENT_SWITCH_AT = new Date('2026-12-05T01:00:00+07:00').getTime();
export const SCHEDULED_EVENT_TARIFFS = {
  car_fee: 20000,
  bike_fee: 10000,
  box_fee: 25000,
};

export function applyScheduledTariff(
  settings: ParkingSettings,
  now: number = Date.now()
): ParkingSettings {
  if (now >= SCHEDULED_EVENT_SWITCH_AT && (settings.updated_at || 0) < SCHEDULED_EVENT_SWITCH_AT) {
    return {
      ...settings,
      ...SCHEDULED_EVENT_TARIFFS,
      updated_at: SCHEDULED_EVENT_SWITCH_AT,
    };
  }
  return settings;
}

const LOCAL_STORAGE_PARKINGS = 'event_parkings_v2';
const LOCAL_STORAGE_SETTINGS = 'event_settings_v1';
const LOCAL_STORAGE_USERS = 'event_users_v1';
const LOCAL_STORAGE_SESSION = 'event_session_v1';
const LOCAL_STORAGE_LOGS = 'event_logs_v2';
const FIREBASE_AUTH_TIMEOUT_MS = 5000;

// Broadcast channel untuk auto-sync tab browser dalam mode lokal
let localBroadcast: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    localBroadcast = new BroadcastChannel('parkir_event_sync');
  } catch {
    localBroadcast = null;
  }
}

function notifyLocalChange() {
  if (localBroadcast) {
    localBroadcast.postMessage({ type: 'SYNC' });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('parkir_local_sync'));
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error(`Firebase request timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

// Helper: format nama jenis kendaraan
export function formatVehicleType(type: VehicleType | string): string {
  switch (type) {
    case 'mobil':
      return 'Mobil';
    case 'motor':
      return 'Motor';
    case 'box':
    case 'foodtruck':
      return 'Mobil Box / Food Truck';
    default:
      return type;
  }
}

// Helper: ambil angka dari plat nomor
export function extractNumbersOnly(plate: string): string {
  return plate.replace(/\D/g, '');
}

// Helper: format plat nomor otomatis jadi rapi
export function formatPlateNumber(raw: string): string {
  return raw.toUpperCase().replace(/\s+/g, ' ').trim();
}

// Helper: Format Rupiah
export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

// Helper: Format Waktu
export function formatDateTime(timestamp: number): string {
  if (!timestamp) return '-';
  const d = new Date(timestamp);
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
    ' (' + d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) + ')';
}

/* ============================================================
   AUTH & USER MANAGEMENT
============================================================ */

export function getLocalUsers(): UserAccount[] {
  if (typeof window === 'undefined') return DEFAULT_USERS;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_USERS);
    if (!raw) {
      localStorage.setItem(LOCAL_STORAGE_USERS, JSON.stringify(DEFAULT_USERS));
      return DEFAULT_USERS;
    }
    const stored: UserAccount[] = JSON.parse(raw);
    const existingUsernames = new Set(stored.map(u => u.username.toLowerCase()));
    const missingDefaults = DEFAULT_USERS.filter(u => !existingUsernames.has(u.username.toLowerCase()));
    if (missingDefaults.length > 0) {
      const merged = [...stored, ...missingDefaults];
      localStorage.setItem(LOCAL_STORAGE_USERS, JSON.stringify(merged));
      return merged;
    }
    return stored;
  } catch {
    return DEFAULT_USERS;
  }
}

export function saveLocalUsers(users: UserAccount[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(LOCAL_STORAGE_USERS, JSON.stringify(users));
  notifyLocalChange();
}

export async function authenticateUser(usernameInput: string, passwordInput: string): Promise<UserAccount | null> {
  const username = usernameInput.trim().toLowerCase();
  const password = passwordInput.trim();

  // Mode Firebase jika aktif
  if (isFirebaseConfigured && db) {
    try {
      const q = query(collection(db, 'users'), where('username', '==', username));
      const snapshot = await withTimeout(getDocs(q), FIREBASE_AUTH_TIMEOUT_MS);
      if (!snapshot.empty) {
        const userData = snapshot.docs[0].data() as UserAccount;
        if (userData.password === password) {
          saveSession(userData);
          return userData;
        }
      }
    } catch (err) {
      console.warn('Firebase auth fallback to local:', err);
    }
  }

  // Fallback ke daftar akun lokal
  const users = getLocalUsers();
  const user = users.find(u => u.username.toLowerCase() === username && u.password === password);
  if (user) {
    saveSession(user);
    addActivityLog({
      officer_name: user.name,
      action_type: 'LOGIN',
      description: `Petugas ${user.name} (${user.username}) berhasil login ke sistem.`,
    });
    return user;
  }
  return null;
}

export function saveSession(user: UserAccount) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(LOCAL_STORAGE_SESSION, JSON.stringify(user));
  }
}

export function getSession(): UserAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SESSION);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(LOCAL_STORAGE_SESSION);
  }
}

/* ============================================================
   SETTINGS (TARIF DINAMIS OLEH ADMIN)
============================================================ */

export function getLocalSettings(): ParkingSettings {
  if (typeof window === 'undefined') return applyScheduledTariff(DEFAULT_SETTINGS);
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SETTINGS);
    const parsed = raw ? (JSON.parse(raw) as ParkingSettings) : DEFAULT_SETTINGS;
    return applyScheduledTariff(parsed);
  } catch {
    return applyScheduledTariff(DEFAULT_SETTINGS);
  }
}

export async function updateSettings(settings: Partial<ParkingSettings>): Promise<void> {
  const current = getLocalSettings();
  const updated: ParkingSettings = {
    ...current,
    ...settings,
    updated_at: Date.now(),
  };

  if (typeof window !== 'undefined') {
    localStorage.setItem(LOCAL_STORAGE_SETTINGS, JSON.stringify(updated));
    notifyLocalChange();
    try {
      fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      }).catch(() => {});
    } catch {}
  }

  if (isFirebaseConfigured && db) {
    try {
      await setDoc(doc(db, 'settings', 'config'), updated, { merge: true });
    } catch (err) {
      console.error('Failed to update Firestore settings:', err);
    }
  }
}

export function subscribeSettings(callback: (settings: ParkingSettings) => void): () => void {
  const syncAndEmit = (raw: ParkingSettings) => {
    const resolved = applyScheduledTariff(raw);
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_SETTINGS, JSON.stringify(resolved));
    }
    // Jika baru saja melewati jadwal 5 Des 01:00 WIB, persist idempoten ke Firestore & API
    if (resolved.updated_at === SCHEDULED_EVENT_SWITCH_AT && (raw.updated_at || 0) < SCHEDULED_EVENT_SWITCH_AT) {
      if (isFirebaseConfigured && db) {
        setDoc(doc(db, 'settings', 'config'), resolved, { merge: true }).catch(() => {});
      }
      if (typeof window !== 'undefined') {
        fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(resolved),
        }).catch(() => {});
      }
    }
    callback(resolved);
    return resolved;
  };

  // Callback pertama kali dengan nilai lokal (sudah mengecek jadwal)
  const initial = getLocalSettings();
  callback(initial);

  // Ambil dari server API jika data server lebih baru
  if (typeof window !== 'undefined') {
    fetch('/api/settings')
      .then(res => res.json())
      .then((data: ParkingSettings) => {
        if (data && data.updated_at) {
          const resolved = applyScheduledTariff(data);
          const current = getLocalSettings();
          if (!current.updated_at || resolved.updated_at > current.updated_at) {
            syncAndEmit(resolved);
          }
        }
      })
      .catch(() => {});
  }

  // Sinkronisasi antar-tab di browser yang sama (Dashboard <-> Checkin <-> Checkout)
  const handleLocal = () => callback(getLocalSettings());
  if (localBroadcast) {
    localBroadcast.addEventListener('message', handleLocal);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('parkir_local_sync', handleLocal);
    window.addEventListener('storage', handleLocal);
  }

  // Real-time listener Firebase Firestore
  let unsubFirestore: (() => void) | null = null;
  if (isFirebaseConfigured && db) {
    try {
      unsubFirestore = onSnapshot(
        doc(db, 'settings', 'config'),
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data() as ParkingSettings;
            syncAndEmit(data);
          } else if (db) {
            setDoc(doc(db, 'settings', 'config'), initial);
          }
        },
        (err) => {
          console.warn('Firestore settings listener error (falling back to local/polling):', err);
        }
      );
    } catch (err) {
      console.warn('Failed to attach Firestore snapshot:', err);
    }
  }

  // Pantau jadwal 5 Des 01:00 WIB (bekerja meski tab terbuka semalaman atau HP sempat sleep)
  let scheduleFired = Date.now() >= SCHEDULED_EVENT_SWITCH_AT;
  const checkScheduleTransition = () => {
    if (!scheduleFired && Date.now() >= SCHEDULED_EVENT_SWITCH_AT) {
      scheduleFired = true;
      const currentRaw = (() => {
        try {
          const r = typeof window !== 'undefined' ? localStorage.getItem(LOCAL_STORAGE_SETTINGS) : null;
          return r ? (JSON.parse(r) as ParkingSettings) : DEFAULT_SETTINGS;
        } catch {
          return DEFAULT_SETTINGS;
        }
      })();
      syncAndEmit(currentRaw);
    }
  };

  const scheduleInterval = typeof window !== 'undefined' && !scheduleFired
    ? setInterval(checkScheduleTransition, 10000)
    : null;

  if (typeof document !== 'undefined' && !scheduleFired) {
    document.addEventListener('visibilitychange', checkScheduleTransition);
  }

  // Polling server API setiap 4 detik untuk perangkat yang offline / fallback multi-device
  const pollInterval = typeof window !== 'undefined' ? setInterval(() => {
    fetch('/api/settings')
      .then(res => res.json())
      .then((data: ParkingSettings) => {
        if (data && data.updated_at) {
          const resolved = applyScheduledTariff(data);
          const current = getLocalSettings();
          if (!current.updated_at || resolved.updated_at > current.updated_at) {
            syncAndEmit(resolved);
          }
        }
      })
      .catch(() => {});
  }, 4000) : null;

  return () => {
    if (unsubFirestore) unsubFirestore();
    if (scheduleInterval) clearInterval(scheduleInterval);
    if (pollInterval) clearInterval(pollInterval);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', checkScheduleTransition);
    }
    if (localBroadcast) localBroadcast.removeEventListener('message', handleLocal);
    if (typeof window !== 'undefined') {
      window.removeEventListener('parkir_local_sync', handleLocal);
      window.removeEventListener('storage', handleLocal);
    }
  };
}

/* ============================================================
   PARKING TRANSACTIONS (CHECK-IN & CHECK-OUT)
============================================================ */

export function getLocalParkings(): ParkingRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_PARKINGS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalParkings(records: ParkingRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    // Batasi cache localStorage ke 500 data terbaru agar tidak melebihi kuota 5MB browser
    localStorage.setItem(LOCAL_STORAGE_PARKINGS, JSON.stringify(records.slice(0, 500)));
  } catch (err) {
    console.warn('localStorage quota warning:', err);
  }
  notifyLocalChange();
}

// Check-in kendaraan baru
export async function createParkingRecord(params: {
  plate_number: string;
  vehicle_type: VehicleType;
  fee: number;
  payment_method?: PaymentMethod;
  entry_officer: string;
}): Promise<ParkingRecord> {
  const cleanPlate = formatPlateNumber(params.plate_number);
  const numbersOnly = extractNumbersOnly(cleanPlate);
  const method: PaymentMethod = params.payment_method || 'CASH';

  const newRecord: ParkingRecord = {
    id: 'prk_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    plate_number: cleanPlate,
    plate_numbers_only: numbersOnly,
    vehicle_type: params.vehicle_type,
    fee: params.fee,
    payment_method: method,
    status: 'PARKED',
    entry_time: Date.now(),
    exit_time: null,
    entry_officer: params.entry_officer,
    exit_officer: null,
  };

  // Simpan ke local cache (aman untuk offline)
  const current = getLocalParkings();
  saveLocalParkings([newRecord, ...current]);

  if (isFirebaseConfigured && db) {
    try {
      await setDoc(doc(db, 'parkings', newRecord.id), newRecord);
    } catch (err) {
      console.error('Firestore check-in write failed, stored locally:', err);
    }
  } else if (typeof window !== 'undefined') {
    fetch('/api/parkings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRecord),
    }).catch(() => {});
    addActivityLog({
      officer_name: params.entry_officer,
      action_type: 'CHECK_IN',
      plate_number: cleanPlate,
      vehicle_type: params.vehicle_type,
      amount: params.fee,
      payment_method: method,
      description: `Petugas ${params.entry_officer} input kendaraan ${cleanPlate} (${formatVehicleType(params.vehicle_type)}) - ${formatIDR(params.fee)} [${method}]`,
    });
  }

  return newRecord;
}

// Check-out kendaraan
export async function checkoutParkingRecord(id: string, exit_officer: string): Promise<boolean> {
  const exitTime = Date.now();
  const current = getLocalParkings();
  const index = current.findIndex(p => p.id === id);

  if (index !== -1) {
    const updated: ParkingRecord = {
      ...current[index],
      status: 'EXITED',
      exit_time: exitTime,
      exit_officer,
    };
    current[index] = updated;
    saveLocalParkings([...current]);
  }

  if (isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'parkings', id), {
        status: 'EXITED',
        exit_time: exitTime,
        exit_officer,
      });
      return true;
    } catch (err) {
      console.error('Firestore check-out update failed:', err);
      return index !== -1;
    }
  }

  if (index === -1) return false;

  if (typeof window !== 'undefined') {
    fetch('/api/parkings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        status: 'EXITED',
        exit_time: exitTime,
        exit_officer,
      }),
    }).catch(() => {});
  }

  const target = current[index];
  addActivityLog({
    officer_name: exit_officer,
    action_type: 'CHECK_OUT',
    plate_number: target.plate_number,
    vehicle_type: target.vehicle_type,
    amount: target.fee,
    description: `Petugas ${exit_officer} verifikasi keluar kendaraan ${target.plate_number} (${formatVehicleType(target.vehicle_type)})`,
  });

  return true;
}

// Emergency Check-out & Pay at Exit (Kendaraan tanpa data masuk)
export async function emergencyPayAndExit(params: {
  plate_number: string;
  vehicle_type: VehicleType;
  fee: number;
  payment_method?: PaymentMethod;
  exit_officer: string;
}): Promise<ParkingRecord> {
  const cleanPlate = formatPlateNumber(params.plate_number);
  const numbersOnly = extractNumbersOnly(cleanPlate);
  const now = Date.now();
  const method: PaymentMethod = params.payment_method || 'CASH';

  const emergencyRecord: ParkingRecord = {
    id: 'prk_emg_' + now + '_' + Math.random().toString(36).substring(2, 7),
    plate_number: cleanPlate,
    plate_numbers_only: numbersOnly,
    vehicle_type: params.vehicle_type,
    fee: params.fee,
    payment_method: method,
    status: 'EXITED',
    entry_time: now,
    exit_time: now,
    entry_officer: params.exit_officer + ` (Bayar di Pintu Keluar - ${method})`,
    exit_officer: params.exit_officer,
  };

  const current = getLocalParkings();
  saveLocalParkings([emergencyRecord, ...current]);

  if (isFirebaseConfigured && db) {
    try {
      await setDoc(doc(db, 'parkings', emergencyRecord.id), emergencyRecord);
    } catch (err) {
      console.error('Firestore emergency exit write failed:', err);
    }
  } else if (typeof window !== 'undefined') {
    fetch('/api/parkings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(emergencyRecord),
    }).catch(() => {});
    addActivityLog({
      officer_name: params.exit_officer,
      action_type: 'EMERGENCY_EXIT',
      plate_number: cleanPlate,
      vehicle_type: params.vehicle_type,
      amount: params.fee,
      payment_method: method,
      description: `Petugas ${params.exit_officer} tagih darurat di pintu keluar untuk ${cleanPlate} (${formatVehicleType(params.vehicle_type)}) - ${formatIDR(params.fee)} [${method}]`,
    });
  }

  return emergencyRecord;
}

// Real-time subscription KHUSUS per petugas check-in (hemat ~95% Firestore read)
export function subscribeOfficerParkings(
  officerName: string,
  callback: (records: ParkingRecord[]) => void
): () => void {
  const filterOwn = (list: ParkingRecord[]) =>
    list.filter((r) => r.entry_officer === officerName).sort((a, b) => b.entry_time - a.entry_time);

  callback(filterOwn(getLocalParkings()));

  if (isFirebaseConfigured && db) {
    const q = query(collection(db, 'parkings'), where('entry_officer', '==', officerName));
    const unsub = onSnapshot(q, (snapshot) => {
      const records: ParkingRecord[] = [];
      snapshot.forEach((docSnap) => {
        records.push(docSnap.data() as ParkingRecord);
      });
      records.sort((a, b) => b.entry_time - a.entry_time);
      callback(records);
    });
    return unsub;
  }

  return subscribeParkings((all) => callback(filterOwn(all)));
}

// Real-time subscription untuk seluruh transaksi parkir (Gate Keluar & Dashboard)
export function subscribeParkings(callback: (records: ParkingRecord[]) => void): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(collection(db, 'parkings'), orderBy('entry_time', 'desc'));
    const unsub = onSnapshot(q, (snapshot) => {
      const records: ParkingRecord[] = [];
      snapshot.forEach(docSnap => {
        records.push(docSnap.data() as ParkingRecord);
      });
      // Offline cache sudah ditangani Firestore IndexedDB; tidak menulis ribuan data ke localStorage 5MB
      callback(records);
    });
    return unsub;
  }

  callback(getLocalParkings());

  // Ambil data terbaru dari server API & sync 2 arah otomatis (mode lokal non-Firebase)
  const fetchFromServer = () => {
    if (typeof window !== 'undefined') {
      fetch('/api/parkings')
        .then(res => res.json())
        .then((serverData: ParkingRecord[]) => {
          if (Array.isArray(serverData)) {
            const localData = getLocalParkings();

            const mergedMap = new Map<string, ParkingRecord>();
            serverData.forEach(r => mergedMap.set(r.id, r));

            localData.forEach(r => {
              if (!mergedMap.has(r.id)) {
                mergedMap.set(r.id, r);
                fetch('/api/parkings', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(r),
                }).catch(() => {});
              }
            });

            const merged = Array.from(mergedMap.values()).sort((a, b) => b.entry_time - a.entry_time);
            saveLocalParkings(merged);
            callback(merged);
          }
        })
        .catch(() => {});
    }
  };

  fetchFromServer();

  // Polling server API setiap 1.5 detik untuk sinkronisasi instan antar HP & Laptop
  const pollInterval = typeof window !== 'undefined' ? setInterval(fetchFromServer, 1500) : null;

  const handleLocal = () => callback(getLocalParkings());
  if (localBroadcast) {
    localBroadcast.addEventListener('message', handleLocal);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('parkir_local_sync', handleLocal);
    window.addEventListener('storage', handleLocal);
  }

  return () => {
    if (pollInterval) clearInterval(pollInterval);
    if (localBroadcast) localBroadcast.removeEventListener('message', handleLocal);
    if (typeof window !== 'undefined') {
      window.removeEventListener('parkir_local_sync', handleLocal);
      window.removeEventListener('storage', handleLocal);
    }
  };
}

/* ============================================================
   STATS & EXPORT REKAP CSV
============================================================ */

export function calculateSummaryStats(records: ParkingRecord[]): SummaryStats {
  let totalParked = 0;
  let totalExited = 0;
  let totalRevenue = 0;
  let cashRevenue = 0;
  let qrisRevenue = 0;
  let carRevenue = 0;
  let bikeRevenue = 0;
  let boxRevenue = 0;
  let carCount = 0;
  let bikeCount = 0;
  let boxCount = 0;

  for (const r of records) {
    if (r.status === 'PARKED') {
      totalParked++;
    } else {
      totalExited++;
    }

    const fee = r.fee || 0;
    totalRevenue += fee;

    if (r.payment_method === 'QRIS') {
      qrisRevenue += fee;
    } else {
      cashRevenue += fee;
    }

    if (r.vehicle_type === 'mobil') {
      carCount++;
      carRevenue += fee;
    } else if (r.vehicle_type === 'motor') {
      bikeCount++;
      bikeRevenue += fee;
    } else if (r.vehicle_type === 'box' || (r.vehicle_type as string) === 'foodtruck') {
      boxCount++;
      boxRevenue += fee;
    }
  }

  return {
    totalParked,
    totalExited,
    totalVehicles: records.length,
    totalRevenue,
    cashRevenue,
    qrisRevenue,
    carRevenue,
    bikeRevenue,
    boxRevenue,
    carCount,
    bikeCount,
    boxCount,
  };
}

export function exportParkingsToCSV(records: ParkingRecord[], eventName = 'Event_Parkir') {
  const headers = [
    'ID Transaksi',
    'Nomor Polisi',
    'Jenis Kendaraan',
    'Tarif (Rp)',
    'Metode Bayar',
    'Status',
    'Waktu Masuk',
    'Waktu Keluar',
    'Petugas Masuk',
    'Petugas Keluar',
  ];

  const rows = records.map(r => [
    `"${r.id}"`,
    `"${r.plate_number}"`,
    `"${formatVehicleType(r.vehicle_type)}"`,
    r.fee,
    `"${r.payment_method}"`,
    `"${r.status === 'PARKED' ? 'Sedang Parkir' : 'Sudah Keluar'}"`,
    `"${r.entry_time ? new Date(r.entry_time).toLocaleString('id-ID') : '-'}"`,
    `"${r.exit_time ? new Date(r.exit_time).toLocaleString('id-ID') : '-'}"`,
    `"${r.entry_officer || '-'}"`,
    `"${r.exit_officer || '-'}"`,
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const timestamp = new Date().toISOString().slice(0, 10);
  link.setAttribute('href', url);
  link.setAttribute('download', `${eventName}_Laporan_Parkir_${timestamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/* ============================================================
   OFFICER ACTIVITY LOGS (LOG AKTIVITAS PETUGAS)
============================================================ */

export function deriveActivityLogsFromParkings(records: ParkingRecord[]): ActivityLog[] {
  const logs: ActivityLog[] = [];
  for (const r of records) {
    if (r.id.startsWith('prk_emg_')) {
      logs.push({
        id: 'log_emg_' + r.id,
        timestamp: r.entry_time,
        officer_name: r.exit_officer || r.entry_officer,
        action_type: 'EMERGENCY_EXIT',
        plate_number: r.plate_number,
        vehicle_type: r.vehicle_type,
        amount: r.fee,
        payment_method: r.payment_method,
        description: `Petugas ${r.exit_officer || r.entry_officer} tagih darurat di pintu keluar untuk ${r.plate_number} (${formatVehicleType(r.vehicle_type)}) - ${formatIDR(r.fee)} [${r.payment_method || 'CASH'}]`,
      });
    } else {
      logs.push({
        id: 'log_in_' + r.id,
        timestamp: r.entry_time,
        officer_name: r.entry_officer,
        action_type: 'CHECK_IN',
        plate_number: r.plate_number,
        vehicle_type: r.vehicle_type,
        amount: r.fee,
        payment_method: r.payment_method,
        description: `Petugas ${r.entry_officer} input kendaraan ${r.plate_number} (${formatVehicleType(r.vehicle_type)}) - ${formatIDR(r.fee)} [${r.payment_method || 'CASH'}]`,
      });
      if (r.status === 'EXITED' && r.exit_time) {
        logs.push({
          id: 'log_out_' + r.id,
          timestamp: r.exit_time,
          officer_name: r.exit_officer || 'Gate Keluar',
          action_type: 'CHECK_OUT',
          plate_number: r.plate_number,
          vehicle_type: r.vehicle_type,
          amount: r.fee,
          payment_method: r.payment_method,
          description: `Petugas ${r.exit_officer || 'Gate Keluar'} verifikasi keluar kendaraan ${r.plate_number} (${formatVehicleType(r.vehicle_type)})`,
        });
      }
    }
  }
  logs.sort((a, b) => b.timestamp - a.timestamp);
  return logs;
}

export function getLocalLogs(): ActivityLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_LOGS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalLogs(logs: ActivityLog[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_LOGS, JSON.stringify(logs.slice(0, 200))); // keep latest 200
  } catch {}
  notifyLocalChange();
}

export async function addActivityLog(params: {
  officer_name: string;
  action_type: ActionType;
  plate_number?: string;
  vehicle_type?: VehicleType;
  amount?: number;
  payment_method?: PaymentMethod;
  description: string;
}): Promise<ActivityLog> {
  const newLog: ActivityLog = {
    id: 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
    timestamp: Date.now(),
    officer_name: params.officer_name,
    action_type: params.action_type,
    plate_number: params.plate_number,
    vehicle_type: params.vehicle_type,
    amount: params.amount,
    payment_method: params.payment_method,
    description: params.description,
  };

  const current = getLocalLogs();
  saveLocalLogs([newLog, ...current]);

  if (!isFirebaseConfigured || !db) {
    if (typeof window !== 'undefined') {
      fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLog),
      }).catch(() => {});
    }
  } else if (params.action_type === 'LOGIN') {
    // Hanya log LOGIN yang perlu disimpan ke Firestore (CHECK_IN/CHECK_OUT diturunkan dari data parkings agar hemat 50% write)
    try {
      await setDoc(doc(db, 'activity_logs', newLog.id), {
        id: newLog.id,
        timestamp: newLog.timestamp,
        officer_name: newLog.officer_name,
        action_type: newLog.action_type,
        description: newLog.description,
        plate_number: null,
        vehicle_type: null,
        amount: null,
        payment_method: null,
      });
    } catch (err) {
      console.warn('Firestore login log write failed, saved locally:', err);
    }
  }

  return newLog;
}

export function subscribeActivityLogs(callback: (logs: ActivityLog[]) => void): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(collection(db, 'activity_logs'), orderBy('timestamp', 'desc'), limit(100));
    const unsub = onSnapshot(q, (snapshot) => {
      const logs: ActivityLog[] = [];
      snapshot.forEach((docSnap) => {
        logs.push(docSnap.data() as ActivityLog);
      });
      callback(logs);
    });
    return unsub;
  }

  callback(getLocalLogs());

  const fetchFromServer = () => {
    if (typeof window !== 'undefined') {
      fetch('/api/logs')
        .then(res => res.json())
        .then((serverLogs: ActivityLog[]) => {
          if (Array.isArray(serverLogs)) {
            saveLocalLogs(serverLogs);
            callback(serverLogs);
          }
        })
        .catch(() => {});
    }
  };

  fetchFromServer();

  const pollInterval = typeof window !== 'undefined' ? setInterval(fetchFromServer, 2000) : null;

  const handleLocal = () => callback(getLocalLogs());
  if (localBroadcast) {
    localBroadcast.addEventListener('message', handleLocal);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('parkir_local_sync', handleLocal);
    window.addEventListener('storage', handleLocal);
  }

  return () => {
    if (pollInterval) clearInterval(pollInterval);
    if (localBroadcast) localBroadcast.removeEventListener('message', handleLocal);
    if (typeof window !== 'undefined') {
      window.removeEventListener('parkir_local_sync', handleLocal);
      window.removeEventListener('storage', handleLocal);
    }
  };
}

export function exportLogsToCSV(logs: ActivityLog[], eventName = 'Event_Parkir') {
  const headers = [
    'ID Log',
    'Waktu',
    'Nama Petugas',
    'Tipe Aksi',
    'Plat Nomor',
    'Jenis Kendaraan',
    'Nominal (Rp)',
    'Keterangan Aktivitas',
  ];

  const rows = logs.map(l => [
    `"${l.id}"`,
    `"${new Date(l.timestamp).toLocaleString('id-ID')}"`,
    `"${l.officer_name}"`,
    `"${l.action_type}"`,
    `"${l.plate_number || '-'}"`,
    `"${l.vehicle_type ? formatVehicleType(l.vehicle_type) : '-'}"`,
    l.amount || 0,
    `"${l.description.replace(/"/g, '""')}"`,
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const timestamp = new Date().toISOString().slice(0, 10);
  link.setAttribute('href', url);
  link.setAttribute('download', `${eventName}_Log_Aktivitas_Petugas_${timestamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

