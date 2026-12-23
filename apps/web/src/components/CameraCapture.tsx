'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CIVIC_JURISDICTIONS, type GeoLocation } from '@civicly/shared';
import exifr from 'exifr';
import { Camera, Image as ImageIcon, LocateFixed, MapPin, RefreshCw, X } from 'lucide-react';
import { apiClient } from '@/lib/api';

export interface CapturedPhotoPayload {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  location?: GeoLocation;
  locationSource?: 'photo_exif' | 'photo_missing_exif' | 'live_camera_gps';
  photoTakenAt?: string;
}

function dmsToDecimal(dms: unknown, ref?: unknown): number | undefined {
  if (typeof dms === 'number' && Number.isFinite(dms)) {
    const sign = ref === 'S' || ref === 'W' ? -1 : 1;
    return sign < 0 ? -Math.abs(dms) : dms;
  }
  if (Array.isArray(dms) && dms.length >= 2) {
    const deg = Number(dms[0]);
    const min = Number(dms[1]);
    const sec = Number(dms[2] ?? 0);
    if (Number.isFinite(deg) && Number.isFinite(min) && Number.isFinite(sec)) {
      const dec = Math.abs(deg) + min / 60 + sec / 3600;
      const sign = ref === 'S' || ref === 'W' || deg < 0 ? -1 : 1;
      return dec * sign;
    }
  }
  return undefined;
}

async function extractPhotoMetadata(file: File): Promise<{
  latitude?: number;
  longitude?: number;
  takenAt?: string;
}> {
  try {
    const buffer = await file.arrayBuffer();
    const parsed = (await exifr
      .parse(buffer, { gps: true, tiff: true, exif: true, xmp: true })
      .catch(() => undefined)) as Record<string, unknown> | undefined;

    let latitude =
      typeof parsed?.latitude === 'number' && Number.isFinite(parsed.latitude)
        ? parsed.latitude
        : dmsToDecimal(parsed?.GPSLatitude, parsed?.GPSLatitudeRef);
    let longitude =
      typeof parsed?.longitude === 'number' && Number.isFinite(parsed.longitude)
        ? parsed.longitude
        : dmsToDecimal(parsed?.GPSLongitude, parsed?.GPSLongitudeRef);

    if (latitude === undefined || longitude === undefined) {
      const gps = await exifr.gps(buffer).catch(() => undefined);
      if (
        gps &&
        typeof gps.latitude === 'number' &&
        typeof gps.longitude === 'number' &&
        Number.isFinite(gps.latitude) &&
        Number.isFinite(gps.longitude)
      ) {
        latitude = gps.latitude;
        longitude = gps.longitude;
      }
    }

    // Reject (0, 0) null-island dummy EXIF tags
    if (latitude === 0 && longitude === 0) {
      latitude = undefined;
      longitude = undefined;
    }

    const rawDate = parsed?.DateTimeOriginal ?? parsed?.CreateDate ?? parsed?.ModifyDate;
    const takenAt =
      rawDate instanceof Date && !Number.isNaN(rawDate.getTime())
        ? rawDate.toISOString()
        : undefined;

    return { latitude, longitude, takenAt };
  } catch {
    return {};
  }
}

async function compressGalleryImage(file: File): Promise<{
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read selected photo'));
    reader.readAsDataURL(file);
  });

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Decode failed'));
      el.src = rawDataUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return {
        imageBase64: canvas.toDataURL('image/jpeg', 0.84),
        mimeType: 'image/jpeg',
      };
    }
  } catch {
    // Fall back to raw data URL if browser cannot draw format to canvas
  }

  const mimeType =
    file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
  return { imageBase64: rawDataUrl, mimeType };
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
  const [uploadBusy, setUploadBusy] = useState(false);
  const [locStatus, setLocStatus] = useState<string>('Finding your location...');

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  const detectCurrentLocation = useCallback(async (): Promise<GeoLocation | undefined> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocStatus('Location unavailable — search address after capturing');
      return undefined;
    }

    setLocBusy(true);
    setLocStatus('Finding your street & ward...');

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
            const jCode = resolved.jurisdictionCode ?? 'KMC';
            const jInfo = CIVIC_JURISDICTIONS[jCode];
            setLocStatus(
              jCode === 'KMC'
                ? `Ward ${resolved.wardNumber} · ${jInfo.shortName}`
                : jInfo.shortName,
            );
            setLocBusy(false);
            resolve(resolved);
          } catch {
            setLocation(coords);
            setLocStatus(`${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
            setLocBusy(false);
            resolve(coords);
          }
        },
        () => {
          setLocBusy(false);
          setLocStatus('Location permission needed — tap Locate or search address');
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
        setCameraError('Live camera unavailable in this browser. Use Upload below.');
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
      } catch {
        setCameraError('Camera access blocked. Allow permission or use Upload below.');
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
      locationSource: 'live_camera_gps',
      photoTakenAt: new Date().toISOString(),
    });
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadBusy(true);
    setCameraError(null);
    stopCamera();

    try {
      // 1. Extract EXIF GPS coordinates & capture timestamp strictly from the image file itself
      let exifLocation: GeoLocation | undefined;
      const meta = await extractPhotoMetadata(file);

      if (meta.latitude !== undefined && meta.longitude !== undefined) {
        try {
          exifLocation = await apiClient.resolveLocation({
            latitude: meta.latitude,
            longitude: meta.longitude,
          });
        } catch {
          exifLocation = {
            latitude: meta.latitude,
            longitude: meta.longitude,
          };
        }
      }

      // 2. Compress/encode image cleanly for fast upload
      const encoded = await compressGalleryImage(file);

      // 3. NEVER substitute live device GPS onto a gallery photo — strictly use the photo's EXIF geolocation
      onCaptured({
        imageBase64: encoded.imageBase64,
        mimeType: encoded.mimeType,
        location: exifLocation,
        locationSource: exifLocation ? 'photo_exif' : 'photo_missing_exif',
        photoTakenAt: meta.takenAt,
      });
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Could not read selected gallery photo.');
    } finally {
      setUploadBusy(false);
    }
  };

  const exactStreet = location?.streetAddress || location?.addressText;

  return (
    <div className="cp-card overflow-hidden">
      <div className="relative aspect-[4/3] w-full bg-zinc-100 dark:bg-zinc-950">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {!cameraActive && (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Camera className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Snap a civic issue
            </h2>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Kolkata, Bidhannagar, New Town, Howrah, North &amp; South 24 Parganas.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400 active:scale-[0.98]"
              >
                <Camera className="h-4 w-4" />
                Open camera
              </button>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 shadow-sm transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                <ImageIcon className="h-4 w-4 text-emerald-500" />
                {uploadBusy ? 'Reading photo...' : 'Choose from gallery'}
                <input
                  type="file"
                  accept="image/*,.heic,.heif"
                  onChange={(e) => void handleFileSelected(e)}
                  disabled={uploadBusy}
                  className="hidden"
                />
              </label>
            </div>
            {cameraError && (
              <p className="mt-4 max-w-sm rounded-xl bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {cameraError}
              </p>
            )}
          </div>
        )}

        {cameraActive && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 pt-10">
            <button
              type="button"
              onClick={() => {
                const next = facingMode === 'environment' ? 'user' : 'environment';
                setFacingMode(next);
                void startCamera(next);
              }}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md transition hover:bg-white/30"
              title="Flip camera"
              aria-label="Flip camera"
            >
              <RefreshCw className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => void handleCaptureFrame()}
              className="flex h-14 w-14 items-center justify-center rounded-full border-4 border-white bg-emerald-500 shadow-lg transition hover:bg-emerald-400 active:scale-95"
              aria-label="Take photo"
            >
              <span className="sr-only">Take photo</span>
            </button>

            <button
              type="button"
              onClick={stopCamera}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md transition hover:bg-white/30"
              title="Close camera"
              aria-label="Close camera"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>

      {/* Location bar */}
      <div className="flex flex-col gap-3 border-t border-zinc-200/80 p-4 dark:border-zinc-800 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{locStatus}</span>
          </div>
          {exactStreet && (
            <p className="break-words pl-5 text-xs font-medium leading-snug text-zinc-800 dark:text-zinc-200">
              {exactStreet}
            </p>
          )}
          {location && (
            <p className="pl-5 text-[11px] text-zinc-400 dark:text-zinc-500">
              {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void detectCurrentLocation()}
          disabled={locBusy}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 hover:text-emerald-600 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:text-emerald-400"
        >
          <LocateFixed className="h-3.5 w-3.5" />
          {locBusy ? 'Locating...' : 'Update location'}
        </button>
      </div>
    </div>
  );
}
