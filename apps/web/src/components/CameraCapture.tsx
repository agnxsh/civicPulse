'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoLocation } from '@civicpulse/shared';
import { Camera, LocateFixed, MapPin, RefreshCw, Upload } from 'lucide-react';
import { apiClient } from '@/lib/api';

export interface CapturedPhotoPayload {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  location?: GeoLocation;
}

interface CameraCaptureProps {
  onCaptured: (payload: CapturedPhotoPayload) => void;
}

export function CameraCapture({ onCaptured }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [location, setLocation] = useState<GeoLocation | undefined>(undefined);
  const [locBusy, setLocBusy] = useState(false);
  const [locStatus, setLocStatus] = useState<string>('ACQUIRING GPS TELEMETRY...');

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  const detectCurrentLocation = useCallback(async (): Promise<GeoLocation | undefined> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocStatus('GEO_API UNAVAILABLE // USE LANDMARK LOOKUP IN REPORT');
      return undefined;
    }

    setLocBusy(true);
    setLocStatus('LOCKING HIGH-ACCURACY GPS & STREET ADDRESS...');

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const coords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          };
          try {
            const resolved = await apiClient.resolveLocation(coords);
            setLocation(resolved);
            setLocStatus(
              `WARD ${resolved.wardNumber} [BR-${resolved.boroughRoman}]${resolved.wardMatchSource === 'polygon' ? ' • EXACT' : ''}`,
            );
            setLocBusy(false);
            resolve(resolved);
          } catch {
            setLocation(coords);
            setLocStatus(
              `GPS LOCK // ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
            );
            setLocBusy(false);
            resolve(coords);
          }
        },
        (err) => {
          setLocBusy(false);
          const isInsecureHttp =
            typeof window !== 'undefined' &&
            window.location.protocol === 'http:' &&
            window.location.hostname !== 'localhost' &&
            window.location.hostname !== '127.0.0.1';
          if (isInsecureHttp) {
            setLocStatus('HTTPS REQUIRED FOR MOBILE GPS // USE ADDRESS LOOKUP');
          } else {
            setLocStatus(`GPS DENIED (${err.message}) // TAP GPS LOCK OR SEARCH ADDRESS`);
          }
          resolve(undefined);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
      );
    });
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('LIVE CAMERA STREAM BLOCKED // USE UPLOAD BUTTON BELOW.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? `OPTICS DENIED (${err.message}) // USE UPLOAD BUTTON BELOW.`
            : 'CAMERA PERMISSION DENIED // USE UPLOAD BUTTON BELOW.',
        );
      }
    },
    [stopCamera],
  );

  useEffect(() => {
    void detectCurrentLocation();
    return () => stopCamera();
  }, [detectCurrentLocation, stopCamera]);

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const width = video.videoWidth || 1024;
    const height = video.videoHeight || 768;
    const scale = Math.min(1, 1280 / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    stopCamera();
    const activeLoc = location ?? (await detectCurrentLocation());
    onCaptured({
      imageBase64: dataUrl,
      mimeType: 'image/jpeg',
      location: activeLoc,
    });
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const mimeType =
        file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
      stopCamera();
      const activeLoc = location ?? (await detectCurrentLocation());
      onCaptured({
        imageBase64: result,
        mimeType,
        location: activeLoc,
      });
    };
    reader.readAsDataURL(file);
  };

  const exactStreet = location?.streetAddress || location?.addressText;

  return (
    <div className="cp-bezel relative">
      <span className="pointer-events-none absolute left-0 top-0 z-10 h-3 w-3 border-l-2 border-t-2 border-red-500" />
      <span className="pointer-events-none absolute right-0 top-0 z-10 h-3 w-3 border-r-2 border-t-2 border-red-500" />
      <span className="pointer-events-none absolute bottom-0 left-0 z-10 h-3 w-3 border-b-2 border-l-2 border-amber-400" />
      <span className="pointer-events-none absolute bottom-0 right-0 z-10 h-3 w-3 border-b-2 border-r-2 border-amber-400" />

      <div className="flex items-center justify-between gap-2 border-b border-amber-500/40 bg-black px-3 py-2 text-[10px] font-bold uppercase tracking-wider">
        <span className="truncate text-amber-400">CAM // FEED_01</span>
        <span className={`shrink-0 ${cameraActive ? 'text-red-500' : 'text-zinc-400'}`}>
          {cameraActive ? '● REC READY' : '○ STANDBY'}
        </span>
      </div>

      <div className="relative aspect-[4/3] w-full bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {!cameraActive && (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="mb-4 border-2 border-amber-500/70 bg-amber-500/10 p-4">
              <Camera className="h-8 w-8 text-amber-400" />
            </div>
            <p className="text-sm font-bold uppercase tracking-widest text-white">
              CAPTURE CIVIC EVIDENCE
            </p>
            <p className="mt-1.5 max-w-xs text-[11px] leading-relaxed text-zinc-400">
              POINT AT POTHOLES, GARBAGE VATS, WATERLOGGING, BROKEN STREETLIGHTS, OR HAZARDS IN
              KOLKATA.
            </p>
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 border-2 border-amber-400 bg-amber-500 px-5 py-2.5 text-xs font-extrabold uppercase tracking-widest text-black transition hover:border-white hover:bg-white"
            >
              <Camera className="h-4 w-4" />
              ENGAGE LIVE CAMERA
            </button>
            {cameraError && (
              <p className="mt-4 max-w-sm border border-red-500/80 bg-red-950/50 px-3 py-2 text-[11px] text-red-300">
                {cameraError}
              </p>
            )}
          </div>
        )}

        {cameraActive && (
          <>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-20 w-20 border border-amber-400/50" />
            </div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-amber-500/40 bg-black/85 p-3.5 sm:p-4">
              <button
                type="button"
                onClick={() => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  void startCamera(next);
                }}
                className="border border-white/40 bg-black px-3 py-2.5 text-xs font-bold uppercase text-white hover:border-amber-400 hover:text-amber-400"
                title="Flip camera"
              >
                <RefreshCw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => void handleCaptureFrame()}
                className="flex h-12 w-24 items-center justify-center border-2 border-red-500 bg-red-600 text-xs font-extrabold uppercase tracking-widest text-white hover:border-amber-400 hover:bg-amber-500 hover:text-black active:scale-95 sm:h-14 sm:w-28"
                aria-label="Capture photo"
              >
                SNAP
              </button>

              <button
                type="button"
                onClick={stopCamera}
                className="border border-red-500/70 bg-black px-3 py-2.5 text-[11px] font-bold uppercase text-red-400 hover:bg-red-600 hover:text-white"
              >
                ABORT
              </button>
            </div>
          </>
        )}
      </div>

      {/* Exact GPS Street Address + Ward Telemetry */}
      <div className="flex flex-col gap-3 border-t border-amber-500/40 bg-[#07070b] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-red-500" />
            <span className="break-words">{locStatus}</span>
          </div>
          {exactStreet && (
            <p className="break-words pl-5 text-xs font-medium leading-snug text-white">
              {exactStreet}
            </p>
          )}
          {location && (
            <p className="pl-5 text-[10px] uppercase tracking-wider text-zinc-400">
              GPS: {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
              {location.accuracyMeters ? ` (±${Math.round(location.accuracyMeters)}m)` : ''}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0 sm:items-center">
          <button
            type="button"
            onClick={() => void detectCurrentLocation()}
            disabled={locBusy}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 border border-amber-500/70 bg-amber-500/10 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-500 hover:text-black disabled:opacity-50"
          >
            <LocateFixed className="h-4 w-4" />
            {locBusy ? 'LOCKING...' : 'GPS LOCK'}
          </button>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 border border-white/40 bg-black px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:border-amber-400 hover:text-amber-300">
            <Upload className="h-4 w-4" />
            UPLOAD
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileSelected}
              className="hidden"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
