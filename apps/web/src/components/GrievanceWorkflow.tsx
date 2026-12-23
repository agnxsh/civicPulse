'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CIVIC_JURISDICTIONS,
  KMC_DEPARTMENTS,
  findBoroughByWard,
  generateFictitiousKolkataName,
  resolveAuthorityEmails,
  type AiAnalysisResult,
  type AuthSession,
  type CivicJurisdictionCode,
  type GeoLocation,
  type GrievanceRecord,
  type KmcDepartmentCode,
  type NearbyDuplicateMatch,
  type Severity,
} from '@civicly/shared';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  LocateFixed,
  Mail,
  Mic,
  Search,
  Send,
  Share2,
  Shuffle,
  Square,
  ThumbsUp,
  UploadCloud,
  WifiOff,
} from 'lucide-react';
import { apiClient } from '@/lib/api';
import {
  enqueueOfflineReport,
  listOfflineReports,
  removeOfflineReport,
  updateOfflineReportStatus,
  type OfflineQueuedReport,
} from '@/lib/offlineQueue';
import { CameraCapture, type CapturedPhotoPayload } from './CameraCapture';
import { ShareBannerPanel } from './ShareBannerPanel';

interface GrievanceWorkflowProps {
  session: AuthSession | null;
  onRequireAuth: () => void;
  onSubmitted: (record: GrievanceRecord) => void;
}

interface QuickIssuePreset {
  label: string;
  departmentCode: KmcDepartmentCode;
  subcategory: string;
  severity: Severity;
  headlinePrefix: string;
}

const QUICK_ISSUE_PRESETS: QuickIssuePreset[] = [
  {
    label: 'Pothole',
    departmentCode: 'ROADS',
    subcategory: 'Pothole / Damaged Carriageway',
    severity: 'high',
    headlinePrefix: 'Deep pothole / damaged road',
  },
  {
    label: 'Garbage',
    departmentCode: 'SWM',
    subcategory: 'Overflowing Garbage Vat / Compactor',
    severity: 'medium',
    headlinePrefix: 'Unattended garbage pile',
  },
  {
    label: 'Waterlogging',
    departmentCode: 'DRAINAGE',
    subcategory: 'Waterlogging / Stagnant Street Water',
    severity: 'high',
    headlinePrefix: 'Blocked drain / waterlogging',
  },
  {
    label: 'Streetlight',
    departmentCode: 'LIGHTING',
    subcategory: 'Non-Functional Streetlight',
    severity: 'medium',
    headlinePrefix: 'Non-functional streetlight',
  },
  {
    label: 'Water leak',
    departmentCode: 'WATER',
    subcategory: 'Burst / Leaking Water Pipeline',
    severity: 'high',
    headlinePrefix: 'Leaking water pipeline',
  },
  {
    label: 'Exposed wires',
    departmentCode: 'POWER',
    subcategory: 'Low-Hanging / Tangled Overhead Cables',
    severity: 'critical',
    headlinePrefix: 'Exposed electrical wiring',
  },
  {
    label: 'Fallen tree',
    departmentCode: 'PARKS',
    subcategory: 'Fallen Tree / Hazardous Hanging Branch',
    severity: 'high',
    headlinePrefix: 'Fallen tree / branch',
  },
  {
    label: 'Unsafe building',
    departmentCode: 'BUILDING',
    subcategory: 'Dilapidated / Unsafe Structure',
    severity: 'critical',
    headlinePrefix: 'Unsafe building structure',
  },
];

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File | null> {
  try {
    const resp = await fetch(dataUrl);
    const blob = await resp.blob();
    return new File([blob], filename, { type: blob.type || 'image/jpeg' });
  } catch {
    return null;
  }
}

export function GrievanceWorkflow({
  session,
  onRequireAuth,
  onSubmitted,
}: GrievanceWorkflowProps) {
  const [captured, setCaptured] = useState<CapturedPhotoPayload | null>(null);
  const [userNote, setUserNote] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<AiAnalysisResult | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [departmentCode, setDepartmentCode] = useState<KmcDepartmentCode>('ROADS');
  const [subcategory, setSubcategory] = useState(KMC_DEPARTMENTS.ROADS.subcategories[0]);
  const [severity, setSeverity] = useState<Severity>('medium');
  const [resolvedLocation, setResolvedLocation] = useState<GeoLocation | undefined>(undefined);
  const [jurisdictionCode, setJurisdictionCode] = useState<CivicJurisdictionCode>('KMC');
  const [wardNumber, setWardNumber] = useState<number>(46);
  const [streetAddress, setStreetAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [addressText, setAddressText] = useState('');

  const [locLoading, setLocLoading] = useState(false);
  const [locSearchQuery, setLocSearchQuery] = useState('');
  const [locSearchResults, setLocSearchResults] = useState<GeoLocation[]>([]);

  const [guestNameOverride, setGuestNameOverride] = useState(() =>
    generateFictitiousKolkataName(),
  );
  const [preferEmailFallback, setPreferEmailFallback] = useState(false);
  const [receipt, setReceipt] = useState<GrievanceRecord | null>(null);

  // Spatial duplicate detection ("Me Too" clustering)
  const [nearbyDuplicates, setNearbyDuplicates] = useState<NearbyDuplicateMatch[]>([]);
  const [endorsingId, setEndorsingId] = useState<string | null>(null);
  const [endorsedNotice, setEndorsedNotice] = useState<string | null>(null);

  // Offline-first capture queue
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedReport[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  // Multilingual Voice-to-Grievance (Bengali / Hindi / English)
  const [voiceLang, setVoiceLang] = useState<'auto' | 'bn' | 'hi' | 'en'>('auto');
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [transcribingVoice, setTranscribingVoice] = useState(false);
  const [voiceBengaliPreview, setVoiceBengaliPreview] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const syncOfflineQueue = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const queued = await listOfflineReports();
    if (queued.length === 0) {
      setOfflineQueue([]);
      return;
    }
    setSyncingQueue(true);
    try {
      for (const item of queued) {
        await updateOfflineReportStatus(item.id, 'syncing');
        try {
          const loc = item.location ?? { latitude: 22.5656, longitude: 88.3516 };
          let finalTitle = item.title;
          let finalDesc = item.description;
          let finalDept = item.departmentCode;
          let finalSub = item.complaintSubcategory;
          let finalSev = item.severity;

          if (!finalTitle || !finalDesc || !finalDept) {
            const ai = await apiClient.analyzePhoto({
              imageBase64: item.imageBase64,
              mimeType: item.mimeType,
              location: loc,
              userNote: item.userNote,
            });
            finalTitle = ai.title || 'Civic grievance reported from offline queue';
            finalDesc =
              ai.summary ||
              'Offline-captured civic hazard synced automatically upon network restoration.';
            finalDept = ai.departmentCode;
            finalSub = ai.complaintSubcategory;
            finalSev = ai.severity;
          }

          const created = await apiClient.submitGrievance({
            title: finalTitle,
            description: finalDesc,
            departmentCode: finalDept,
            complaintSubcategory: finalSub || KMC_DEPARTMENTS[finalDept].subcategories[0],
            severity: finalSev || 'medium',
            location: loc,
            imageBase64: item.imageBase64,
            mimeType: item.mimeType,
            preferEmailFallback: false,
          });
          await removeOfflineReport(item.id);
          onSubmitted(created);
        } catch (err) {
          await updateOfflineReportStatus(
            item.id,
            'failed',
            err instanceof Error ? err.message : 'Sync failed',
          );
        }
      }
    } finally {
      setOfflineQueue(await listOfflineReports());
      setSyncingQueue(false);
    }
  }, [onSubmitted]);

  useEffect(() => {
    void listOfflineReports().then(setOfflineQueue);
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueue]);

  const applyResolvedLocation = (loc: GeoLocation) => {
    setResolvedLocation(loc);
    if (loc.jurisdictionCode) setJurisdictionCode(loc.jurisdictionCode);
    if (loc.wardNumber) setWardNumber(loc.wardNumber);
    if (loc.streetAddress || loc.addressText) {
      setStreetAddress(loc.streetAddress || loc.addressText || '');
    }
    if (loc.landmark) setLandmark(loc.landmark);
    if (loc.addressText) setAddressText(loc.addressText);
    setLocSearchResults([]);
  };

  const applyPreset = (preset: QuickIssuePreset) => {
    const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
    const place =
      landmark.trim() || streetAddress.trim() || resolvedLocation?.locality || jurisdiction.regionLabel;
    const borough = findBoroughByWard(wardNumber);
    const dept = KMC_DEPARTMENTS[preset.departmentCode];
    setDepartmentCode(preset.departmentCode);
    setSubcategory(preset.subcategory);
    setSeverity(preset.severity);
    setTitle(`${preset.headlinePrefix} at ${place}`.slice(0, 140));
    const areaDetail =
      jurisdictionCode === 'KMC'
        ? `Ward ${wardNumber}, Borough ${borough.roman}`
        : jurisdiction.hasWards
          ? `Ward ${wardNumber}, ${jurisdiction.name}`
          : jurisdiction.name;
    setDescription(
      `On-site photographic evidence of ${preset.headlinePrefix.toLowerCase()} at ${streetAddress || place} (${areaDetail}). This poses an inconvenience and potential safety hazard to local residents and commuters. Kindly dispatch the ${dept.name} team for prompt inspection and repair.`,
    );
  };

  const runAnalysis = async (photo: CapturedPhotoPayload, note?: string) => {
    setAnalyzing(true);
    setError(null);
    try {
      const result = await apiClient.analyzePhoto({
        imageBase64: photo.imageBase64,
        mimeType: photo.mimeType,
        location: photo.location,
        userNote: note?.trim() || undefined,
      });
      setAnalysis(result);
      setDepartmentCode(result.departmentCode);
      setSubcategory(result.complaintSubcategory);
      setSeverity(result.severity);

      if (photo.locationSource === 'photo_missing_exif') {
        // Never overwrite with a default fallback coordinate when a gallery photo lacked EXIF GPS
      } else if (result.suggestedLocation) {
        applyResolvedLocation(result.suggestedLocation);
      } else if (photo.location) {
        applyResolvedLocation(photo.location);
      }

      if (result.problemDetected === false) {
        setTitle('');
        setDescription('');
      } else {
        setTitle(result.title);
        setDescription(result.summary);
      }

      if (result.nearbyDuplicates && result.nearbyDuplicates.length > 0) {
        setNearbyDuplicates(result.nearbyDuplicates);
      } else if (photo.location) {
        const nearby = await apiClient
          .findNearbyGrievances({
            lat: photo.location.latitude,
            lng: photo.location.longitude,
            departmentCode: result.departmentCode,
            radiusMeters: 100,
          })
          .catch(() => ({ matches: [] }));
        setNearbyDuplicates(nearby.matches);
      }
    } catch (err) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueOfflineReport({
          imageBase64: photo.imageBase64,
          mimeType: photo.mimeType,
          location: photo.location,
          userNote: note?.trim() || undefined,
        });
        setOfflineQueue(await listOfflineReports());
        setError('You are offline — photo & GPS saved to Offline Queue and will auto-sync.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not analyze photo');
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleEndorseNearby = async (matchId: string) => {
    setEndorsingId(matchId);
    setError(null);
    try {
      const res = await apiClient.endorseGrievance(matchId, {
        note: userNote.trim() || undefined,
        imageBase64: captured?.imageBase64,
        mimeType: captured?.mimeType ?? 'image/jpeg',
        reporterOverrideName: !session ? guestNameOverride : undefined,
      });
      setEndorsedNotice(
        res.alreadyEndorsed
          ? `You already endorsed ${res.item.trackingNumber} (${res.item.endorsementCount} citizens affected).`
          : `Endorsed ${res.item.trackingNumber}! Now ${res.item.endorsementCount} citizen(s) affected — priority boosted.`,
      );
      setNearbyDuplicates((prev) =>
        prev.map((m) =>
          m.id === matchId ? { ...m, endorsementCount: res.item.endorsementCount } : m,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not endorse report');
    } finally {
      setEndorsingId(null);
    }
  };

  const handleToggleVoiceRecording = async () => {
    if (recordingVoice && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingVoice(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setTranscribingVoice(true);
        setError(null);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read audio'));
            reader.readAsDataURL(blob);
          });
          const res = await apiClient.transcribeVoice({
            audioBase64: base64,
            mimeType: recorder.mimeType || 'audio/webm',
            languageHint: voiceLang,
          });
          setDescription((prev) =>
            prev.trim() ? `${prev.trim()}\n\n${res.formalEnglishText}` : res.formalEnglishText,
          );
          if (res.formalBengaliText) {
            setVoiceBengaliPreview(res.formalBengaliText);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not transcribe voice note');
        } finally {
          setTranscribingVoice(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingVoice(true);
    } catch {
      setError('Microphone permission denied.');
    }
  };

  const handleSaveOffline = async () => {
    if (!captured) return;
    await enqueueOfflineReport({
      imageBase64: captured.imageBase64,
      mimeType: captured.mimeType,
      location: resolvedLocation ?? captured.location,
      userNote: userNote.trim() || undefined,
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      departmentCode,
      complaintSubcategory: subcategory,
      severity,
    });
    setOfflineQueue(await listOfflineReports());
    resetFlow();
  };

  const handlePhotoCaptured = (photo: CapturedPhotoPayload) => {
    setCaptured(photo);
    setReceipt(null);
    setShareFeedback(null);
    if (photo.location) {
      applyResolvedLocation(photo.location);
    } else if (photo.locationSource === 'photo_missing_exif') {
      setResolvedLocation(undefined);
      setStreetAddress('');
      setLandmark('');
      setAddressText('');
    }
    void runAnalysis(photo, userNote);
  };

  const handleRefreshGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Location access unavailable. Search your street below.');
      return;
    }
    setLocLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const resolved = await apiClient.resolveLocation({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          });
          applyResolvedLocation(resolved);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not find KMC ward');
        } finally {
          setLocLoading(false);
        }
      },
      (err) => {
        setLocLoading(false);
        setError(`Location unavailable (${err.message}). Search your street below.`);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSearchAddress = async () => {
    if (locSearchQuery.trim().length < 3) return;
    setLocLoading(true);
    setError(null);
    try {
      const res = await apiClient.searchLocation(locSearchQuery.trim());
      setLocSearchResults(res.results);
      if (res.results.length === 0) {
        setError('No matching Kolkata street found. Try adding a nearby road or area.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Address search failed');
    } finally {
      setLocLoading(false);
    }
  };

  const handleSubmitGrievance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captured) return;
    setSubmitting(true);
    setError(null);
    setShareFeedback(null);

    try {
      const borough = findBoroughByWard(wardNumber);
      const record = await apiClient.submitGrievance({
        title: title.trim(),
        description: description.trim(),
        departmentCode,
        complaintSubcategory: subcategory || KMC_DEPARTMENTS[departmentCode].subcategories[0],
        severity,
        location: {
          latitude: resolvedLocation?.latitude ?? captured.location?.latitude ?? 22.5656,
          longitude: resolvedLocation?.longitude ?? captured.location?.longitude ?? 88.3516,
          streetAddress: streetAddress.trim() || undefined,
          addressText: streetAddress.trim() || addressText || undefined,
          landmark: landmark.trim() || undefined,
          locality: resolvedLocation?.locality,
          pincode: resolvedLocation?.pincode,
          wardNumber,
          boroughRoman: borough.roman,
          wardMatchSource: resolvedLocation?.wardMatchSource,
          withinKmcLimits: jurisdictionCode === 'KMC' ? resolvedLocation?.withinKmcLimits : false,
          jurisdictionCode,
          jurisdictionName: CIVIC_JURISDICTIONS[jurisdictionCode].name,
        },
        imageBase64: captured.imageBase64,
        mimeType: captured.mimeType,
        reporterOverrideName: !session ? guestNameOverride : undefined,
        preferEmailFallback,
      });
      setReceipt(record);
      onSubmitted(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSharePhotoWithWhatsApp = async (record: GrievanceRecord) => {
    setShareFeedback(null);
    const messageText = record.whatsappMessage || `${record.title} (${record.trackingNumber})`;
    const dataUrl = captured?.imageBase64 || record.imagePreviewDataUrl;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && dataUrl) {
      const file = await dataUrlToFile(dataUrl, `${record.trackingNumber}-evidence.jpg`);
      if (file && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `KMC Report ${record.trackingNumber}`,
            text: messageText,
          });
          setShareFeedback('Photo and GPS coordinates sent to your share sheet.');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(messageText).catch(() => {});
    }
    window.open(record.whatsappDeepLink, '_blank', 'noopener,noreferrer');
    setShareFeedback('Opened KMC WhatsApp chat with GPS coordinates and photo link.');
  };

  const resetFlow = () => {
    setCaptured(null);
    setAnalysis(null);
    setReceipt(null);
    setUserNote('');
    setError(null);
    setShareFeedback(null);
    setLocSearchResults([]);
    setNearbyDuplicates([]);
    setEndorsedNotice(null);
    setVoiceBengaliPreview(null);
  };

  const borough = findBoroughByWard(wardNumber);
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const targetEmails = resolveAuthorityEmails(departmentCode, wardNumber, jurisdictionCode);

  if (receipt) {
    const receiptJurisdictionCode: CivicJurisdictionCode =
      receipt.jurisdictionCode ?? receipt.location.jurisdictionCode ?? 'KMC';
    const receiptJurisdiction = CIVIC_JURISDICTIONS[receiptJurisdictionCode];
    const officialPortalUrl = receipt.officialPortalUrl || receiptJurisdiction.portalUrl;
    const anyDeliverySucceeded = receipt.attempts.some((a) => a.success);
    const coordsLabel =
      receipt.location.latitude !== undefined && receipt.location.longitude !== undefined
        ? `${receipt.location.latitude.toFixed(5)}, ${receipt.location.longitude.toFixed(5)}`
        : 'N/A';

    return (
      <div className="cp-card space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
                {anyDeliverySucceeded ? 'Report submitted' : 'Report saved'}
              </h2>
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {receipt.trackingNumber}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {new Date(receipt.createdAt).toLocaleString()}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold capitalize text-emerald-700 dark:text-emerald-300">
            {receipt.status.replace(/_/g, ' ')}
          </span>
        </div>

        {(captured?.imageBase64 || receipt.photoUrl) && (
          <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={captured?.imageBase64 || receipt.photoUrl}
              alt="Submitted photo"
              className="h-16 w-16 shrink-0 rounded-xl object-cover"
            />
            <div className="min-w-0 text-xs">
              <p className="font-bold text-zinc-900 dark:text-white">Photo attached</p>
              <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">GPS: {coordsLabel}</p>
              {receipt.photoUrl && (
                <a
                  href={receipt.photoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-0.5 block truncate text-[11px] font-medium text-emerald-600 underline dark:text-emerald-400"
                >
                  Open photo link
                </a>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900/60 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Street address
            </span>
            <strong className="mt-0.5 block break-words text-sm font-semibold text-zinc-900 dark:text-white">
              {receipt.location.streetAddress || receipt.kmcPayload.communicationAddress}
            </strong>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Reported by
            </span>
            <strong className="text-zinc-900 dark:text-white">
              {receipt.reporterDisplayName}
            </strong>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Authority &amp; Area
            </span>
            <strong className="text-zinc-900 dark:text-white">
              {receiptJurisdictionCode === 'KMC'
                ? `Ward ${receipt.kmcPayload.wardNo} (${receipt.kmcPayload.borough}) · KMC`
                : receiptJurisdiction.hasWards
                  ? `Ward ${receipt.kmcPayload.wardNo} · ${receiptJurisdiction.shortName}`
                  : receiptJurisdiction.name}
            </strong>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Landmark
            </span>
            <strong className="break-words text-zinc-900 dark:text-white">
              {receipt.kmcPayload.premisesOrLandmark}
            </strong>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Department
            </span>
            <strong className="text-zinc-900 dark:text-white">
              {receipt.kmcPayload.departmentName}
            </strong>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-bold text-zinc-500 dark:text-zinc-400">Delivery status</h3>
          {receipt.attempts.map((attempt, idx) => (
            <div
              key={`${attempt.channel}-${idx}`}
              className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <div className="flex items-center justify-between font-semibold">
                <span className="capitalize text-zinc-900 dark:text-white">
                  {attempt.channel.replace(/_/g, ' ')}
                </span>
                <span
                  className={
                    attempt.success
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {attempt.success ? 'Delivered' : 'Use backup below'}
                </span>
              </div>
              <p className="mt-1 break-words text-zinc-600 dark:text-zinc-400">{attempt.message}</p>
            </div>
          ))}
        </div>

        {shareFeedback && (
          <div className="rounded-xl bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
            {shareFeedback}
          </div>
        )}

        {(captured?.imageBase64 || receipt.photoUrl) && (
          <ShareBannerPanel
            data={{
              trackingNumber: receipt.trackingNumber,
              title: receipt.title,
              description: receipt.description,
              departmentCode: receipt.departmentCode,
              departmentName: receipt.kmcPayload.departmentName,
              severity: receipt.severity,
              wardNumber: receipt.kmcPayload.wardNo,
              boroughLabel: receipt.kmcPayload.borough,
              locality: receipt.location.locality,
              jurisdictionCode: receiptJurisdictionCode,
              authorityName: receiptJurisdiction.shortName,
              latitude: receipt.location.latitude,
              longitude: receipt.location.longitude,
              createdAt: receipt.createdAt,
            }}
            imageSource={captured?.imageBase64 || receipt.photoUrl!}
            defaultExpanded={true}
          />
        )}

        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            onClick={() => void handleSharePhotoWithWhatsApp(receipt)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400 sm:w-auto"
          >
            <Share2 className="h-4 w-4 shrink-0" />
            Send photo + GPS on WhatsApp
          </button>

          <a
            href={officialPortalUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 sm:w-auto"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            {receiptJurisdiction.shortName} portal
          </a>

          <a
            href={receipt.whatsappDeepLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 sm:w-auto"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            {receiptJurisdiction.whatsappDisplay
              ? `WhatsApp (${receiptJurisdiction.whatsappDisplay})`
              : 'Share via WhatsApp'}
          </a>

          {receipt.mailtoFallbackUrl && (
            <a
              href={receipt.mailtoFallbackUrl}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 sm:w-auto"
            >
              <Mail className="h-3.5 w-3.5 shrink-0" />
              Send via email
            </a>
          )}

          <button
            type="button"
            onClick={resetFlow}
            className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 sm:w-auto"
          >
            New report
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
            <WifiOff className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              {!isOnline
                ? `Offline mode — ${offlineQueue.length} report(s) queued locally`
                : `${offlineQueue.length} offline report(s) ready to sync`}
            </span>
          </div>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              disabled={syncingQueue}
              onClick={() => void syncOfflineQueue()}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3 py-1 font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              {syncingQueue ? 'Syncing...' : 'Sync now'}
            </button>
          )}
        </div>
      )}

      {!captured ? (
        <div className="space-y-4">
          <CameraCapture onCaptured={handlePhotoCaptured} />
          <div className="cp-card p-4">
            <label className="mb-1.5 block text-xs font-bold text-zinc-700 dark:text-zinc-300">
              Add a note (optional)
            </label>
            <input
              type="text"
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="e.g. Deep pothole near the crossing"
              className="cp-input"
            />
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmitGrievance} className="space-y-4">
          <div className="cp-card overflow-hidden">
            <div className="relative h-60 w-full bg-zinc-100 dark:bg-zinc-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={captured.imageBase64}
                alt="Captured issue"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={resetFlow}
                className="absolute right-3 top-3 rounded-full bg-black/70 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-black"
              >
                Retake
              </button>
            </div>

            <div className="p-4 sm:p-6">
              {analyzing ? (
                <div className="flex items-center gap-3 py-6 text-sm font-semibold text-zinc-700 dark:text-zinc-200">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
                  <span>Analyzing photo and finding street address...</span>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
                      Issue details
                    </h2>
                    {!session && (
                      <button
                        type="button"
                        onClick={onRequireAuth}
                        className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        Sign in instead
                      </button>
                    )}
                  </div>

                  {/* Share card available immediately after taking the snap */}
                  <ShareBannerPanel
                    data={{
                      title: title || `Civic issue in ${jurisdiction.regionLabel}`,
                      description,
                      departmentCode,
                      departmentName: KMC_DEPARTMENTS[departmentCode].name,
                      severity,
                      wardNumber,
                      boroughLabel: `Borough ${borough.roman}`,
                      locality: resolvedLocation?.locality || landmark,
                      jurisdictionCode,
                      authorityName: jurisdiction.shortName,
                      latitude: resolvedLocation?.latitude ?? captured.location?.latitude ?? 22.5656,
                      longitude: resolvedLocation?.longitude ?? captured.location?.longitude ?? 88.3516,
                    }}
                    imageSource={captured.imageBase64}
                    defaultExpanded={false}
                  />

                  {analysis && analysis.problemDetected === false && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-zinc-800 dark:text-zinc-200"
                    >
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <p className="font-bold text-zinc-900 dark:text-white">
                          Everything looks fine — no issue detected
                        </p>
                        <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">
                          {analysis.noProblemMessage ??
                            "There's no problem detected in this photo. Please enter details manually below."}
                        </p>
                      </div>
                    </div>
                  )}

                  {nearbyDuplicates.length > 0 && (
                    <div className="space-y-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-emerald-900 dark:text-emerald-200">
                          {nearbyDuplicates.length} similar unresolved report(s) within 100m
                        </p>
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                          Avoid duplicates
                        </span>
                      </div>
                      {endorsedNotice && (
                        <div className="rounded-xl bg-emerald-500/15 px-3 py-2 font-semibold text-emerald-800 dark:text-emerald-200">
                          {endorsedNotice}
                        </div>
                      )}
                      {nearbyDuplicates.slice(0, 2).map((dup) => (
                        <div
                          key={dup.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-white/80 p-3 dark:bg-zinc-900/80"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold text-zinc-900 dark:text-white">
                              {dup.title}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {dup.distanceMeters}m away · {dup.endorsementCount} citizen(s) affected ·{' '}
                              {dup.trackingNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={endorsingId === dup.id}
                            onClick={() => void handleEndorseNearby(dup.id)}
                            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            {endorsingId === dup.id ? 'Endorsing...' : 'Me Too / Endorse'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {error && (
                    <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div>
                    <p className="mb-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Quick select
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_ISSUE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 hover:bg-emerald-500/10 hover:text-emerald-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-emerald-500 dark:hover:text-emerald-300"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Location & Civic Authority */}
                  <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">
                          Location
                        </span>
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {jurisdictionCode === 'KMC'
                            ? `Ward ${wardNumber} · KMC`
                            : jurisdiction.shortName}
                        </span>
                        {captured.locationSource === 'photo_exif' && (
                          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            From photo GPS
                            {captured.photoTakenAt
                              ? ` · ${new Date(captured.photoTakenAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                              : ''}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleRefreshGps}
                        disabled={locLoading}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <LocateFixed className="h-3.5 w-3.5 text-emerald-500" />
                        {locLoading ? 'Locating...' : 'Use GPS'}
                      </button>
                    </div>

                    {captured.locationSource === 'photo_missing_exif' && !resolvedLocation && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                        No GPS metadata was embedded in this gallery photo (live location was not
                        used). Search the street below, or on iPhone tap{' '}
                        <strong>Options &rarr; Location</strong> when selecting a photo.
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Civic authority
                      </label>
                      <select
                        value={jurisdictionCode}
                        onChange={(e) => {
                          const next = e.target.value as CivicJurisdictionCode;
                          setJurisdictionCode(next);
                          const maxW = CIVIC_JURISDICTIONS[next].maxWard;
                          if (maxW && wardNumber > maxW) setWardNumber(1);
                        }}
                        className="cp-input font-semibold"
                      >
                        {Object.values(CIVIC_JURISDICTIONS).map((j) => (
                          <option key={j.code} value={j.code}>
                            {j.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={locSearchQuery}
                        onChange={(e) => setLocSearchQuery(e.target.value)}
                        placeholder="Search street (Kolkata, Salt Lake, New Town, Howrah, 24 Pgs)..."
                        className="cp-input flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSearchAddress()}
                        disabled={locLoading || locSearchQuery.trim().length < 3}
                        className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-bold text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                      >
                        <Search className="h-3.5 w-3.5" />
                        Search
                      </button>
                    </div>

                    {locSearchResults.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-zinc-200 bg-white p-1.5 dark:border-zinc-700 dark:bg-zinc-900">
                        {locSearchResults.map((res, idx) => {
                          const rCode = res.jurisdictionCode ?? 'KMC';
                          const rLabel =
                            rCode === 'KMC'
                              ? `Ward ${res.wardNumber}`
                              : CIVIC_JURISDICTIONS[rCode].shortName;
                          return (
                            <button
                              key={`${res.latitude}-${res.longitude}-${idx}`}
                              type="button"
                              onClick={() => applyResolvedLocation(res)}
                              className="block w-full rounded-lg px-3 py-2 text-left text-xs transition hover:bg-emerald-500/10"
                            >
                              <span className="font-bold text-zinc-900 dark:text-white">
                                {rLabel} — {res.streetAddress || res.landmark}
                              </span>
                              <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                {res.addressText}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Street address
                      </label>
                      <input
                        type="text"
                        value={streetAddress}
                        onChange={(e) => setStreetAddress(e.target.value)}
                        required
                        placeholder="Street name, locality, PIN"
                        className="cp-input"
                      />
                    </div>

                    <div className={`grid gap-3 ${jurisdiction.hasWards ? 'sm:grid-cols-3' : ''}`}>
                      {jurisdiction.hasWards && (
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                            Ward (1–{jurisdiction.maxWard ?? 144})
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={jurisdiction.maxWard ?? 144}
                            value={wardNumber}
                            onChange={(e) =>
                              setWardNumber(
                                Math.min(
                                  jurisdiction.maxWard ?? 144,
                                  Math.max(1, Number(e.target.value) || 1),
                                ),
                              )
                            }
                            className="cp-input font-semibold"
                          />
                        </div>
                      )}
                      <div className={jurisdiction.hasWards ? 'sm:col-span-2' : ''}>
                        <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                          Landmark
                        </label>
                        <input
                          type="text"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          required
                          placeholder="Nearest crossing or building"
                          className="cp-input"
                        />
                      </div>
                    </div>
                  </div>

                  {!session && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Reporting as (guest name)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={guestNameOverride}
                          onChange={(e) => setGuestNameOverride(e.target.value)}
                          required
                          minLength={2}
                          className="cp-input flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => setGuestNameOverride(generateFictitiousKolkataName())}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                        >
                          <Shuffle className="h-3.5 w-3.5 text-emerald-500" />
                          Random
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Headline
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      minLength={5}
                      placeholder="Short summary of the issue"
                      className="cp-input"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Department
                      </label>
                      <select
                        value={departmentCode}
                        onChange={(e) => {
                          const code = e.target.value as KmcDepartmentCode;
                          setDepartmentCode(code);
                          setSubcategory(KMC_DEPARTMENTS[code].subcategories[0]);
                        }}
                        className="cp-input"
                      >
                        {Object.values(KMC_DEPARTMENTS).map((dept) => (
                          <option key={dept.code} value={dept.code}>
                            {dept.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Category
                      </label>
                      <input
                        type="text"
                        value={subcategory}
                        onChange={(e) => setSubcategory(e.target.value)}
                        required
                        className="cp-input"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Priority
                      </label>
                      <select
                        value={severity}
                        onChange={(e) => setSeverity(e.target.value as Severity)}
                        className="cp-input"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="critical">Urgent</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Description (or record voice note in বাংলা / हिन्दी / English)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={voiceLang}
                          onChange={(e) => setVoiceLang(e.target.value as 'auto' | 'bn' | 'hi' | 'en')}
                          className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                        >
                          <option value="auto">Auto</option>
                          <option value="bn">বাংলা</option>
                          <option value="hi">हिन्दी</option>
                          <option value="en">English</option>
                        </select>
                        <button
                          type="button"
                          disabled={transcribingVoice}
                          onClick={() => void handleToggleVoiceRecording()}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                            recordingVoice
                              ? 'bg-rose-500 text-white'
                              : 'border border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
                          }`}
                        >
                          {recordingVoice ? (
                            <>
                              <Square className="h-3 w-3" /> Stop
                            </>
                          ) : transcribingVoice ? (
                            <>
                              <Loader2 className="h-3 w-3 animate-spin" /> Transcribing...
                            </>
                          ) : (
                            <>
                              <Mic className="h-3 w-3 text-emerald-500" /> Voice Note
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      required
                      minLength={20}
                      placeholder="Describe the issue and exact spot..."
                      className="cp-input"
                    />
                    {voiceBengaliPreview && (
                      <p className="mt-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-[11px] text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                        <strong>বাংলা:</strong> {voiceBengaliPreview}
                      </p>
                    )}
                    {!isOnline && (
                      <button
                        type="button"
                        onClick={() => void handleSaveOffline()}
                        className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-200"
                      >
                        <WifiOff className="h-3.5 w-3.5" />
                        Save to Offline Queue (auto-syncs later)
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                        Sending to {jurisdiction.name}
                      </p>
                      <a
                        href={jurisdiction.portalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        Official site <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-0.5 break-all text-[11px] text-zinc-500 dark:text-zinc-400">
                      {targetEmails.join(', ')}
                    </p>
                    <label className="mt-2.5 flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={preferEmailFallback}
                        onChange={(e) => setPreferEmailFallback(e.target.checked)}
                        className="h-4 w-4 rounded accent-emerald-500"
                      />
                      Send directly via email
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-extrabold text-zinc-950 shadow-sm transition hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {submitting ? 'Submitting report...' : 'Submit report'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
