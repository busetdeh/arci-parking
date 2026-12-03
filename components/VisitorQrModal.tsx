'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, QrCode, Camera, CheckCircle2, Clock } from 'lucide-react';
import { ParkingRecord } from '@/lib/types';
import { encodeParkingQRPayload } from '@/lib/qr';
import { formatIDR, formatVehicleType } from '@/lib/storage';

interface VisitorQrModalProps {
  record: ParkingRecord | null;
  eventName: string;
  onClose: () => void;
}

export default function VisitorQrModal({ record, eventName, onClose }: VisitorQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!record) {
      setQrDataUrl('');
      return;
    }

    const payload = encodeParkingQRPayload(record);
    QRCode.toDataURL(payload, {
      width: 340,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('QR generation failed:', err));
  }, [record]);

  if (!record) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl p-4 sm:p-5 max-w-sm w-full shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col">
        {/* Top bar */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 uppercase tracking-wider">
            <QrCode className="w-4 h-4" /> Tiket QR Pengunjung
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* High-contrast white ticket card (optimized to be photographed by visitor phone camera) */}
        <div className="bg-white text-slate-950 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col items-center text-center">
          <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">
            {eventName || 'ARCI PARKING'}
          </div>
          <div className="text-xs font-extrabold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full flex items-center gap-1 mb-2">
            <CheckCircle2 className="w-3.5 h-3.5" /> LUNAS ({record.payment_method === 'QRIS' ? 'QRIS' : 'TUNAI'})
          </div>

          <div className="text-3xl font-black tracking-widest text-slate-950 leading-tight">
            {record.plate_number}
          </div>
          <div className="text-xs font-bold text-slate-600 mt-0.5 mb-3">
            {formatVehicleType(record.vehicle_type)} &bull; {formatIDR(record.fee)}
          </div>

          {/* QR Code */}
          <div className="p-2 bg-white border-2 border-slate-200 rounded-2xl shadow-inner mb-3">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Tiket ${record.plate_number}`}
                className="w-56 h-56 sm:w-60 sm:h-60 object-contain block"
              />
            ) : (
              <div className="w-56 h-56 sm:w-60 sm:h-60 flex items-center justify-center text-xs text-slate-400">
                Membuat QR Code...
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Clock className="w-3.5 h-3.5" />
            <span>
              Masuk:{' '}
              {new Date(record.entry_time).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
            ID: {record.id.slice(-10).toUpperCase()}
          </div>
        </div>

        {/* Instruction for attendant */}
        <div className="mt-3 mb-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] flex items-center gap-2">
          <Camera className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Minta pengunjung <strong>foto QR Code</strong> di atas untuk ditunjukkan saat keluar di Pintu Keluar.
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm tracking-wide shadow-lg shadow-emerald-600/25 active:scale-[0.98] transition-all cursor-pointer"
        >
          SELESAI &amp; INPUT BERIKUTNYA
        </button>
      </div>
    </div>
  );
}
