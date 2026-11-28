export type Role = 'checkin_car' | 'checkin_bike' | 'checkout' | 'admin';

export interface UserAccount {
  id: string;
  username: string;
  password: string; // Password sederhana untuk petugas lapangan
  name: string;
  role: Role;
}

export type VehicleType = 'mobil' | 'motor' | 'box' | 'foodtruck';
export type ParkingStatus = 'PARKED' | 'EXITED';
export type PaymentMethod = 'CASH' | 'QRIS';

export interface ParkingRecord {
  id: string;
  plate_number: string;          // contoh: "B 1234 ABC" (uppercase, rapi)
  plate_numbers_only: string;    // contoh: "1234" (untuk index pencarian cepat di gate keluar)
  vehicle_type: VehicleType;
  fee: number;
  payment_method: PaymentMethod;
  status: ParkingStatus;
  entry_time: number;            // Unix timestamp (ms)
  exit_time: number | null;      // Unix timestamp (ms)
  entry_officer: string;         // nama/username petugas masuk
  exit_officer: string | null;   // nama/username petugas keluar
}

export interface ParkingSettings {
  car_fee: number;
  bike_fee: number;
  box_fee: number;
  foodtruck_fee: number;
  event_name: string;
  updated_at: number;
}

export interface SummaryStats {
  totalParked: number;
  totalExited: number;
  totalVehicles: number;
  totalRevenue: number;
  cashRevenue: number;
  qrisRevenue: number;
  carRevenue: number;
  bikeRevenue: number;
  boxRevenue: number;
  foodtruckRevenue: number;
  carCount: number;
  bikeCount: number;
  boxCount: number;
  foodtruckCount: number;
}

export type ActionType = 'CHECK_IN' | 'CHECK_OUT' | 'EMERGENCY_EXIT' | 'LOGIN';

export interface ActivityLog {
  id: string;
  timestamp: number;
  officer_name: string;
  action_type: ActionType;
  plate_number?: string | null;
  vehicle_type?: VehicleType | null;
  amount?: number | null;
  payment_method?: PaymentMethod | null;
  description: string;
}

