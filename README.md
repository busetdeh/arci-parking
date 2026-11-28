# 🚗 Parkir Event Web App (Konser & Acara)

Aplikasi web manajemen parkir modern, ringan (*lightweight*), responsif (*mobile-first*), tanpa printer (*paperless*), dan tanpa kartu RFID fisik. Dirancang khusus untuk mobilitas tinggi petugas di area parkir acara / konser musik dengan sistem tarif flat tunai di pintu masuk.

---

## ⚡ Fitur Utama

1. **Check-In Cepat (< 3 detik per kendaraan)**:
   - Form input plat nomor dengan *auto-uppercase* dan pembersih spasi otomatis.
   - Tombol simpan besar 1-tap dengan *haptic feedback* (getar) dan efek suara konfirmasi (Web Audio API).
   - Layar bawah menampilkan counter pribadi: **Total Uang Tunai di Kantong Petugas** & **Jumlah Kendaraan Diinput**.
2. **Check-Out Bubaran Konser (Pencarian Instan)**:
   - Kolom pencarian numerik auto-focus.
   - Cukup ketik **3–4 digit angka** nopol (misal: `1234`), daftar mobil/motor berstatus `PARKED` langsung muncul seketika (*live filter*).
   - 1-Tap konfirmasi keluar (mencegah duplikasi keluar).
   - Tombol darurat *"Tagih di Pintu Keluar"* jika ada kendaraan yang belum tercatat saat masuk.
3. **Dashboard Admin & Koordinator**:
   - Live metrics: Total Uang Tunai, Mobil vs Motor, Kendaraan di Dalam, Kendaraan Keluar.
   - **Rekap Setoran Kas per Petugas**: Memudahkan penghitungan setoran fisik uang tunai di akhir shift.
   - **Pengaturan Tarif Dinamis**: Admin dapat mengubah tarif flat mobil & motor yang langsung ter-update di HP semua petugas secara *real-time*.
   - **Export Laporan (CSV / Excel)**: Satu klik unduh seluruh rekap riwayat parkir untuk pembukuan.
4. **Offline-Ready & Auto-Sync**:
   - Berjalan lancar di browser Android & Safari iPhone (dapat di-install ke Home Screen sebagai PWA).
   - Mendukung mode **Local Offline / Demo** (langsung jalan tanpa setup) dan **Firebase Firestore** untuk cloud sync antar banyak perangkat.

---

## 🔑 Akun & Kredensial Default

Sistem sudah dilengkapi akun bawaan untuk pengujian instan:

| Role | Username | Password | Deskripsi |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | `123` | Akses Dashboard, ubah tarif, kelola petugas, export CSV |
| **Gate Mobil 1** | `mobil1` | `123` | Petugas masuk khusus mobil (default tarif mobil) |
| **Gate Mobil 2** | `mobil2` | `123` | Petugas masuk mobil 2 |
| **Gate Motor 1** | `motor1` | `123` | Petugas masuk khusus motor (default tarif motor) |
| **Gate Motor 2** | `motor2` | `123` | Petugas masuk motor 2 |
| **Gate Keluar 1** | `keluar1` | `123` | Petugas verifikasi di pintu keluar |
| **Gate Keluar 2** | `keluar2` | `123` | Petugas verifikasi di pintu keluar |

*(Admin juga dapat menambah petugas baru atau mengubah password langsung dari dashboard)*

---

## 🚀 Menjalankan Secara Lokal

```bash
# 1. Jalankan development server
npm run dev

# 2. Buka browser
http://localhost:3000
```

> **Catatan Mode Demo**: Aplikasi langsung dapat digunakan tanpa konfigurasi Firebase. Buka di 2 tab browser berbeda untuk melihat sinkronisasi antar perangkat lokal.

---

## ☁️ Menghubungkan ke Firebase Firestore (Gratis)

Untuk sinkronisasi antar HP petugas yang sebenarnya di lapangan via jaringan internet:
1. Buka [Firebase Console](https://console.firebase.google.com/) dan buat project baru (gratis plan Spark).
2. Buat database **Cloud Firestore** dalam mode *Production* atau *Test Mode*.
3. Buka **Project Settings** > **General** > **Your apps** > Pilih icon Web `</>`.
4. Salin konfigurasinya ke file `.env.local`:
```env
NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSy...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=project-id.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=project-id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=project-id.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456...
NEXT_PUBLIC_FIREBASE_APP_ID=1:123456...
```

---

## 🌐 Deploy ke Vercel

1. Push repository ini ke GitHub / GitLab.
2. Buka [Vercel](https://vercel.com/) dan import repository Anda.
3. Tambahkan Environment Variables dari file `.env.local` di dashboard Vercel (jika menggunakan Firebase).
4. Klik **Deploy**! Aplikasi Anda langsung aktif dengan domain HTTPS otomatis.
