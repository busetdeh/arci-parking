'use client';

import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { X, Camera, RefreshCw, ImageUp, AlertTriangle, QrCode } from 'lucide-react';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
}

export default function QrScannerModal({ open, onClose, onScanSuccess }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const handledRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string>('');
  const [isStarting, setIsStarting] = useState<boolean>(false);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      handledRef.current = false;
      setCameraError('');
      return;
    }

    let cancelled = false;
    handledRef.current = false;
    setCameraError('');
    setIsStarting(true);

    const startScanner = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setIsStarting(false);
        setCameraError(
          'Kamera tidak dapat diakses pada koneksi ini. Pastikan web dibuka via HTTPS atau gunakan tombol "Pilih Foto QR".'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        await video.play();
        setIsStarting(false);

        // Prepare native BarcodeDetector when available (Chrome Android / Desktop)
        let detector: NativeBarcodeDetector | null = null;
        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try {
            const BarcodeDetectorCtor = (
              window as unknown as {
                BarcodeDetector: new (opts: { formats: string[] }) => NativeBarcodeDetector;
              }
            ).BarcodeDetector;
            detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
          } catch {
            detector = null;
          }
        }

        let lastScanTime = 0;

        const tick = async (timestamp: number) => {
          if (cancelled || handledRef.current) return;

          if (timestamp - lastScanTime >= 120 && video.readyState >= video.HAVE_ENOUGH_DATA) {
            lastScanTime = timestamp;

            // Try hardware-accelerated BarcodeDetector first
            if (detector) {
              try {
                const barcodes = await detector.detect(video);
                if (barcodes.length > 0 && barcodes[0].rawValue && !handledRef.current) {
                  handledRef.current = true;
                  stopCamera();
                  onScanSuccess(barcodes[0].rawValue);
                  return;
                }
              } catch {
                // Fall back to jsQR below
              }
            }

            // Universal fallback: jsQR on canvas frame
            const canvas = canvasRef.current;
            if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
              const targetWidth = Math.min(video.videoWidth, 800);
              const scale = targetWidth / video.videoWidth;
              const targetHeight = Math.round(video.videoHeight * scale);

              canvas.width = targetWidth;
              canvas.height = targetHeight;

              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
                const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
                const code = jsQR(imageData.data, targetWidth, targetHeight, {
                  inversionAttempts: 'attemptBoth',
                });
                if (code && code.data && !handledRef.current) {
                  handledRef.current = true;
                  stopCamera();
                  onScanSuccess(code.data);
                  return;
                }
              }
            }
          }

          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        setIsStarting(false);
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
          setCameraError('Izin kamera ditolak. Aktifkan izin kamera di browser atau gunakan tombol "Pilih Foto QR".');
        } else {
          setCameraError('Gagal membuka kamera. Pastikan tidak sedang dipakai aplikasi lain atau gunakan "Pilih Foto QR".');
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, facingMode, onScanSuccess]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = canvasRef.current || document.createElement('canvas');
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, canvas.width, canvas.height, {
        inversionAttempts: 'attemptBoth',
      });

      if (code && code.data) {
        stopCamera();
        onScanSuccess(code.data);
      } else {
        setCameraError('QR Code tidak terbaca di foto tersebut. Pastikan QR terlihat jelas dan coba lagi.');
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setCameraError('Gagal membaca file gambar.');
    };

    img.src = objectUrl;
    e.target.value = '';
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl p-4 sm:p-5 max-w-md w-full shadow-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-400">
            <QrCode className="w-5 h-5" />
            <span>Scan QR Tiket Pengunjung</span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-3">
          Arahkan kamera ke foto QR Code di HP pengunjung untuk validasi plat nomor otomatis.
        </p>

        {/* Camera Viewport */}
        <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-[4/3] flex items-center justify-center mb-3">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${cameraError ? 'hidden' : 'block'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {/* Scanning Frame Overlay */}
          {!cameraError && !isStarting && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-52 h-52 sm:w-56 sm:h-56 border-2 border-amber-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.55)] relative">
                <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-amber-400 rounded-tl-xl" />
                <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-amber-400 rounded-tr-xl" />
                <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-amber-400 rounded-bl-xl" />
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-amber-400 rounded-br-xl" />
              </div>
            </div>
          )}

          {isStarting && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-300 bg-slate-950/80">
              <div className="w-7 h-7 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
              <span>Menyalakan kamera...</span>
            </div>
          )}

          {cameraError && (
            <div className="p-5 text-center flex flex-col items-center gap-2">
              <AlertTriangle className="w-8 h-8 text-amber-400" />
              <p className="text-xs text-red-300 font-medium leading-relaxed">{cameraError}</p>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
            className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Ganti Kamera</span>
          </button>

          <label className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
            <ImageUp className="w-4 h-4 text-amber-400" />
            <span>Pilih Foto QR</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          className="mt-2 w-full py-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white font-bold text-xs cursor-pointer"
        >
          Tutup Scanner (Ketik Manual)
        </button>
      </div>
    </div>
  );
}
