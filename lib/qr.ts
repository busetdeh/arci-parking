import { ParkingRecord } from './types';

export interface ParsedParkingQR {
  valid: boolean;
  recordId?: string;
  plateNumber?: string;
  raw: string;
}

/**
 * Menghasilkan payload string ringkas agar QR Code berkerapatan rendah
 * sehingga mudah difoto layar HP dan di-scan ulang di pintu keluar.
 */
export function encodeParkingQRPayload(record: Pick<ParkingRecord, 'id' | 'plate_number'>): string {
  return `ARCI|${record.id}|${record.plate_number}`;
}

/**
 * Mem-parse & memvalidasi hasil scan QR Code tiket parkir ARCI.
 */
export function parseParkingQRPayload(rawInput: string): ParsedParkingQR {
  const raw = rawInput.trim();
  if (!raw.startsWith('ARCI|')) {
    return { valid: false, raw };
  }

  const parts = raw.split('|');
  if (parts.length < 3 || !parts[1] || !parts[2]) {
    return { valid: false, raw };
  }

  return {
    valid: true,
    recordId: parts[1].trim(),
    plateNumber: parts.slice(2).join('|').trim().toUpperCase(),
    raw,
  };
}
