'use client';

import { useState } from 'react';
import {
  KMC_DEPARTMENTS,
  KOLKATA_CIVIC_CONTACTS,
  findBoroughByWard,
  generateFictitiousKolkataName,
  resolveAuthorityEmails,
  type AiAnalysisResult,
  type AuthSession,
  type GeoLocation,
  type GrievanceRecord,
  type KmcDepartmentCode,
  type Severity,
} from '@civicpulse/shared';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  LocateFixed,
  Mail,
  Search,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '@/lib/api';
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
    label: 'POTHOLE / ROAD',
    departmentCode: 'ROADS',
    subcategory: 'Pothole / Damaged Carriageway',
    severity: 'high',
    headlinePrefix: 'Deep pothole / damaged carriageway',
  },
  {
    label: 'GARBAGE VAT',
    departmentCode: 'SWM',
    subcategory: 'Overflowing Garbage Vat / Compactor',
    severity: 'medium',
    headlinePrefix: 'Unattended garbage accumulation',
  },
  {
    label: 'WATERLOGGING / DRAIN',
    departmentCode: 'DRAINAGE',
    subcategory: 'Waterlogging / Stagnant Street Water',
    severity: 'high',
    headlinePrefix: 'Blocked drain / waterlogging',
  },
  {
    label: 'STREETLIGHT OUT',
    departmentCode: 'LIGHTING',
    subcategory: 'Non-Functional Streetlight',
    severity: 'medium',
    headlinePrefix: 'Non-functional streetlight',
  },
  {
    label: 'WATER PIPE LEAK',
    departmentCode: 'WATER',
    subcategory: 'Burst / Leaking Water Pipeline',
    severity: 'high',
    headlinePrefix: 'Leaking / burst water pipeline',
  },
  {
    label: 'EXPOSED WIRES',
    departmentCode: 'POWER',
    subcategory: 'Low-Hanging / Tangled Overhead Cables',
    severity: 'critical',
    headlinePrefix: 'Hazardous exposed electrical wiring',
  },
  {
    label: 'FALLEN TREE',
    departmentCode: 'PARKS',
    subcategory: 'Fallen Tree / Hazardous Hanging Branch',
    severity: 'high',
    headlinePrefix: 'Fallen tree / hazardous branch',
  },
  {
    label: 'UNSAFE BUILDING',
    departmentCode: 'BUILDING',
    subcategory: 'Dilapidated / Unsafe Structure',
    severity: 'critical',
    headlinePrefix: 'Dilapidated / unsafe building structure',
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

  const applyResolvedLocation = (loc: GeoLocation) => {
    setResolvedLocation(loc);
    if (loc.wardNumber) setWardNumber(loc.wardNumber);
    if (loc.streetAddress || loc.addressText) {
      setStreetAddress(loc.streetAddress || loc.addressText || '');
    }
    if (loc.landmark) setLandmark(loc.landmark);
    if (loc.addressText) setAddressText(loc.addressText);
    setLocSearchResults([]);
  };

  const applyPreset = (preset: QuickIssuePreset) => {
    const place = landmark.trim() || streetAddress.trim() || resolvedLocation?.locality || 'Kolkata';
    const borough = findBoroughByWard(wardNumber);
    const dept = KMC_DEPARTMENTS[preset.departmentCode];
    setDepartmentCode(preset.departmentCode);
    setSubcategory(preset.subcategory);
    setSeverity(preset.severity);
    setTitle(`${preset.headlinePrefix} at ${place}`.slice(0, 140));
    setDescription(
      `On-site photographic evidence of ${preset.headlinePrefix.toLowerCase()} at ${streetAddress || place} (Ward ${wardNumber}, Borough ${borough.roman}). This poses an inconvenience and potential safety hazard to local residents and commuters. Kindly dispatch the ${dept.name} team for prompt inspection and repair.`,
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

      if (result.suggestedLocation) {
        applyResolvedLocation(result.suggestedLocation);
      }

      if (result.problemDetected === false) {
        setTitle('');
        setDescription('');
      } else {
        setTitle(result.title);
        setDescription(result.summary);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze photo');
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePhotoCaptured = (photo: CapturedPhotoPayload) => {
    setCaptured(photo);
    setReceipt(null);
    setShareFeedback(null);
    void runAnalysis(photo, userNote);
  };

  const handleRefreshGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Browser geolocation unavailable. Use the Kolkata address lookup below.');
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
          setError(err instanceof Error ? err.message : 'Failed to resolve GPS to KMC ward');
        } finally {
          setLocLoading(false);
        }
      },
      (err) => {
        setLocLoading(false);
        setError(
          `GPS access failed (${err.message}). Search your Kolkata street or landmark below.`,
        );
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
        setError('No matching Kolkata street/landmark found. Try adding a nearby road or area name.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Address lookup failed');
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
          withinKmcLimits: resolvedLocation?.withinKmcLimits,
        },
        imageBase64: captured.imageBase64,
        mimeType: captured.mimeType,
        reporterOverrideName: !session ? guestNameOverride : undefined,
        preferEmailFallback,
      });
      setReceipt(record);
      onSubmitted(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit grievance');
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
            title: `KMC Grievance ${record.trackingNumber}`,
            text: messageText,
          });
          setShareFeedback('Photo + GPS coordinates handed off to your share sheet (pick WhatsApp).');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
    }

    // Fallback: copy full message (with coordinates + photo link) & open KMC WhatsApp chat
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(messageText).catch(() => {});
    }
    window.open(record.whatsappDeepLink, '_blank', 'noopener,noreferrer');
    setShareFeedback('Opened KMC WhatsApp chat with GPS coordinates & evidence photo link.');
  };

  const resetFlow = () => {
    setCaptured(null);
    setAnalysis(null);
    setReceipt(null);
    setUserNote('');
    setError(null);
    setShareFeedback(null);
    setLocSearchResults([]);
  };

  const borough = findBoroughByWard(wardNumber);
  const targetEmails = resolveAuthorityEmails(departmentCode, wardNumber);

  if (receipt) {
    const anyDeliverySucceeded = receipt.attempts.some((a) => a.success);
    const coordsLabel =
      receipt.location.latitude !== undefined && receipt.location.longitude !== undefined
        ? `${receipt.location.latitude.toFixed(6)}, ${receipt.location.longitude.toFixed(6)}`
        : 'N/A';

    return (
      <div className="cp-bezel space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-amber-500/40 pb-4">
          <div className="flex items-center gap-3">
            <div className="border-2 border-amber-400 bg-amber-500/15 p-2.5 text-amber-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-widest text-white sm:text-base">
                {anyDeliverySucceeded
                  ? 'CONFIRMATION // DISPATCHED TO KMC'
                  : 'CONFIRMATION // REPORT LOGGED'}
              </h2>
              <p className="text-xs text-amber-400">
                REF_ID: <span className="font-bold text-white">{receipt.trackingNumber}</span>
              </p>
              <p className="text-[10px] text-zinc-400">
                TIMESTAMP: {new Date(receipt.createdAt).toLocaleString()}
              </p>
            </div>
          </div>
          <span className="border border-red-500 bg-red-600/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-red-400">
            {receipt.status.replace(/_/g, ' ')}
          </span>
        </div>

        {(captured?.imageBase64 || receipt.photoUrl) && (
          <div className="flex items-center gap-3 border border-amber-500/30 bg-black p-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={captured?.imageBase64 || receipt.photoUrl}
              alt="Submitted evidence"
              className="h-16 w-16 shrink-0 border border-amber-500/60 object-cover"
            />
            <div className="min-w-0 text-[11px] text-zinc-300">
              <p className="font-bold uppercase text-amber-400">PHOTO EVIDENCE ATTACHED</p>
              <p className="mt-0.5 break-words text-white">GPS: {coordsLabel}</p>
              {receipt.photoUrl && (
                <a
                  href={receipt.photoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-0.5 block truncate text-[10px] text-amber-300 underline"
                >
                  {receipt.photoUrl}
                </a>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-3 border border-white/20 bg-black p-4 text-xs text-zinc-200 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <span className="text-amber-400">EXACT STREET ADDRESS:</span>{' '}
            <strong className="break-words text-white">
              {receipt.location.streetAddress || receipt.kmcPayload.communicationAddress}
            </strong>
          </div>
          <div>
            <span className="text-amber-400">REPORTER:</span>{' '}
            <strong className="text-white">{receipt.reporterDisplayName}</strong>{' '}
            {receipt.isFictitiousReporter && <em className="text-zinc-400">[GUEST ALIAS]</em>}
          </div>
          <div>
            <span className="text-amber-400">SECTOR:</span>{' '}
            <strong className="text-white">
              WARD {receipt.kmcPayload.wardNo} ({receipt.kmcPayload.borough})
            </strong>
          </div>
          <div>
            <span className="text-amber-400">PREMISES:</span>{' '}
            <strong className="break-words text-white">{receipt.kmcPayload.premisesOrLandmark}</strong>
          </div>
          <div>
            <span className="text-amber-400">DEPT:</span>{' '}
            <strong className="text-white">{receipt.kmcPayload.departmentName}</strong>
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">
            DELIVERY AUDIT TRAIL (PORTAL &rarr; EMAIL)
          </h3>
          <div className="space-y-2">
            {receipt.attempts.map((attempt, idx) => (
              <div
                key={`${attempt.channel}-${idx}`}
                className={`border p-3 text-xs ${
                  attempt.success
                    ? 'border-amber-400/70 bg-amber-500/10 text-zinc-100'
                    : 'border-red-500 bg-red-950/40 text-red-200'
                }`}
              >
                <div className="flex items-center justify-between font-bold uppercase tracking-wider">
                  <span className="text-amber-400">{attempt.channel.replace(/_/g, ' ')}</span>
                  <span className={attempt.success ? 'text-white' : 'text-red-400'}>
                    {attempt.success ? '[DELIVERED]' : '[USE BACKUP BELOW]'}
                  </span>
                </div>
                <p className="mt-1 break-words text-zinc-200">{attempt.message}</p>
                {attempt.fallbackReason && (
                  <p className="mt-0.5 break-words text-[11px] text-red-300">
                    DETAIL: {attempt.fallbackReason}
                  </p>
                )}
                {attempt.referenceId && (
                  <p className="mt-0.5 break-all text-[11px] text-amber-300">
                    REF: {attempt.referenceId}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {shareFeedback && (
          <div className="border border-amber-400 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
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
              latitude: receipt.location.latitude,
              longitude: receipt.location.longitude,
              createdAt: receipt.createdAt,
            }}
            imageSource={captured?.imageBase64 || receipt.photoUrl!}
            defaultExpanded={true}
          />
        )}

        <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:flex-wrap sm:gap-3">
          <button
            type="button"
            onClick={() => void handleSharePhotoWithWhatsApp(receipt)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 border-2 border-amber-400 bg-amber-500 px-4 py-2.5 text-center text-xs font-extrabold uppercase tracking-wider text-black hover:border-white hover:bg-white sm:w-auto"
          >
            <Share2 className="h-4 w-4 shrink-0" />
            SHARE PHOTO + GPS TO WHATSAPP
          </button>

          <a
            href={receipt.whatsappDeepLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 border border-amber-400/80 bg-black px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-500 hover:text-black sm:w-auto"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            KMC WHATSAPP ({KOLKATA_CIVIC_CONTACTS.kmcWhatsAppDisplay})
          </a>

          {receipt.mailtoFallbackUrl && (
            <a
              href={receipt.mailtoFallbackUrl}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 border border-red-500 bg-red-950/40 px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-red-300 hover:bg-red-600 hover:text-white sm:w-auto"
            >
              <Mail className="h-3.5 w-3.5 shrink-0" />
              SEND VIA EMAIL APP
            </a>
          )}

          <button
            type="button"
            onClick={resetFlow}
            className="min-h-[44px] w-full border border-white/50 bg-black px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:border-red-500 hover:text-red-400 sm:w-auto"
          >
            NEW CAPTURE
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!captured ? (
        <div className="space-y-4">
          <CameraCapture onCaptured={handlePhotoCaptured} />
          <div className="cp-bezel p-4">
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-amber-400">
              OPTIONAL FIELD NOTE (E.G. &ldquo;DEEP POTHOLE&rdquo;, &ldquo;BROKEN STREETLIGHT&rdquo;)
            </label>
            <input
              type="text"
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="Enter quick context before snapping..."
              className="w-full border border-white/30 bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmitGrievance} className="space-y-4">
          <div className="cp-bezel">
            <div className="relative h-56 w-full border-b border-amber-500/50 bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={captured.imageBase64}
                alt="Captured civic issue"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={resetFlow}
                className="absolute right-3 top-3 border border-red-500 bg-black/90 px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest text-red-400 hover:bg-red-600 hover:text-white"
              >
                RETAKE
              </button>
            </div>

            <div className="p-4 sm:p-5">
              {analyzing ? (
                <div className="flex items-center gap-3 py-6 text-xs font-bold uppercase tracking-widest text-amber-400">
                  <Sparkles className="h-5 w-5 animate-pulse text-red-500" />
                  <span>ANALYZING EVIDENCE &amp; RESOLVING STREET ADDRESS + WARD...</span>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-400">
                      <Sparkles className="h-4 w-4 text-red-500" />
                      KOLKATA GRIEVANCE PACKET
                    </div>
                    {!session && (
                      <button
                        type="button"
                        onClick={onRequireAuth}
                        className="text-[11px] font-bold uppercase tracking-wider text-amber-400 underline hover:text-white"
                      >
                        AUTH: OTP / GOOGLE / APPLE
                      </button>
                    )}
                  </div>

                  {/* Share CivicPulse Banner right after taking the snap (before submitting!) */}
                  <ShareBannerPanel
                    data={{
                      title: title || `Civic Issue in Ward ${wardNumber}`,
                      description,
                      departmentCode,
                      departmentName: KMC_DEPARTMENTS[departmentCode].kmcPortalLabel,
                      severity,
                      wardNumber,
                      boroughLabel: `Borough ${borough.roman}`,
                      locality: resolvedLocation?.locality || landmark,
                      latitude: resolvedLocation?.latitude ?? captured.location?.latitude ?? 22.5656,
                      longitude: resolvedLocation?.longitude ?? captured.location?.longitude ?? 88.3516,
                    }}
                    imageSource={captured.imageBase64}
                    defaultExpanded={false}
                  />

                  {analysis && analysis.problemDetected === false && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 border-2 border-red-500 bg-red-950/40 p-3.5 text-xs text-white"
                    >
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <div className="space-y-1">
                        <p className="font-bold uppercase tracking-wider text-amber-400">
                          NOTICE // EVERYTHING LOOKS FINE — NO PROBLEM DETECTED
                        </p>
                        <p className="text-zinc-200">
                          {analysis.noProblemMessage ??
                            "There's no problem detected in this photo. Please enter things manually below."}
                        </p>
                      </div>
                    </div>
                  )}

                  {error && (
                    <div className="flex items-center gap-2 border border-red-500 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                      QUICK-FILL PROBLEM VECTOR (SETS HEADLINE + DEPT)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_ISSUE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className="border border-amber-500/60 bg-black px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 transition hover:border-amber-400 hover:bg-amber-500 hover:text-black"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Location, Exact Street Address & KMC Ward Box */}
                  <div className="space-y-3 border border-white/25 bg-black p-3.5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                        <span>GEO &amp; KMC WARD</span>
                        {resolvedLocation?.wardMatchSource === 'polygon' && (
                          <span className="border border-amber-400 bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                            EXACT POLYGON
                          </span>
                        )}
                        {resolvedLocation?.withinKmcLimits === false && (
                          <span className="border border-red-500 bg-red-600/20 px-1.5 py-0.5 text-[9px] text-red-300">
                            OUTSIDE KMC LIMIT
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleRefreshGps}
                        disabled={locLoading}
                        className="inline-flex min-h-[38px] w-full items-center justify-center gap-1 border border-amber-500 bg-amber-500/10 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-500 hover:text-black disabled:opacity-50 sm:w-auto"
                      >
                        <LocateFixed className="h-3.5 w-3.5" />
                        {locLoading ? 'RESOLVING...' : 'GPS LOCK'}
                      </button>
                    </div>

                    {resolvedLocation && (
                      <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                        GPS COORDS: {resolvedLocation.latitude.toFixed(6)},{' '}
                        {resolvedLocation.longitude.toFixed(6)}
                      </p>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={locSearchQuery}
                        onChange={(e) => setLocSearchQuery(e.target.value)}
                        placeholder="Search Kolkata street / landmark..."
                        className="min-w-0 flex-1 border border-white/30 bg-[#07070b] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSearchAddress()}
                        disabled={locLoading || locSearchQuery.trim().length < 3}
                        className="inline-flex min-h-[40px] shrink-0 items-center gap-1 border border-white bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-black hover:border-amber-400 hover:bg-amber-400 disabled:opacity-50"
                      >
                        <Search className="h-3.5 w-3.5" />
                        FIND
                      </button>
                    </div>

                    {locSearchResults.length > 0 && (
                      <div className="space-y-1 border border-amber-500/50 bg-[#09090d] p-1.5">
                        {locSearchResults.map((res, idx) => (
                          <button
                            key={`${res.latitude}-${res.longitude}-${idx}`}
                            type="button"
                            onClick={() => applyResolvedLocation(res)}
                            className="block w-full border border-transparent px-2.5 py-1.5 text-left text-xs hover:border-amber-400 hover:bg-amber-500/15"
                          >
                            <span className="font-bold text-amber-300">
                              WARD {res.wardNumber} [BR-{res.boroughRoman}] — {res.streetAddress || res.landmark}
                            </span>
                            <span className="block truncate text-[10px] text-zinc-400">
                              {res.addressText}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        EXACT STREET ADDRESS
                      </label>
                      <input
                        type="text"
                        value={streetAddress}
                        onChange={(e) => setStreetAddress(e.target.value)}
                        required
                        placeholder="House/Premises No., Street Name, Locality, Kolkata PIN"
                        className="w-full border border-white/30 bg-[#07070b] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          KMC WARD (1–144)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={144}
                          value={wardNumber}
                          onChange={(e) =>
                            setWardNumber(Math.min(144, Math.max(1, Number(e.target.value) || 1)))
                          }
                          className="w-full border border-white/30 bg-[#07070b] px-3 py-2 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          LANDMARK / PREMISES
                        </label>
                        <input
                          type="text"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          required
                          placeholder="Nearest crossing, building, or landmark"
                          className="w-full border border-white/30 bg-[#07070b] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {!session && (
                    <div className="border border-amber-500/40 bg-black p-3">
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        GUEST FICTITIOUS ALIAS (ANONYMOUS MODE)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={guestNameOverride}
                          onChange={(e) => setGuestNameOverride(e.target.value)}
                          required
                          minLength={2}
                          className="min-w-0 flex-1 border border-white/30 bg-[#07070b] px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setGuestNameOverride(generateFictitiousKolkataName())}
                          className="shrink-0 border border-amber-500/70 bg-black px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-500 hover:text-black"
                        >
                          SHUFFLE
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      PROBLEM HEADLINE
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      minLength={5}
                      placeholder="Enter problem headline manually or tap a quick-fill chip above"
                      className="w-full border border-white/30 bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        KMC DEPARTMENT
                      </label>
                      <select
                        value={departmentCode}
                        onChange={(e) => {
                          const code = e.target.value as KmcDepartmentCode;
                          setDepartmentCode(code);
                          setSubcategory(KMC_DEPARTMENTS[code].subcategories[0]);
                        }}
                        className="w-full border border-white/30 bg-black px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                      >
                        {Object.values(KMC_DEPARTMENTS).map((dept) => (
                          <option key={dept.code} value={dept.code}>
                            {dept.name} ({dept.authority})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        COMPLAINT CATEGORY
                      </label>
                      <input
                        type="text"
                        value={subcategory}
                        onChange={(e) => setSubcategory(e.target.value)}
                        required
                        className="w-full border border-white/30 bg-black px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        SEVERITY
                      </label>
                      <select
                        value={severity}
                        onChange={(e) => setSeverity(e.target.value as Severity)}
                        className="w-full border border-white/30 bg-black px-3 py-2 text-xs uppercase text-white focus:border-amber-400 focus:outline-none"
                      >
                        <option value="low">LOW</option>
                        <option value="medium">MEDIUM</option>
                        <option value="high">HIGH</option>
                        <option value="critical">CRITICAL</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      FORMAL GRIEVANCE DESCRIPTION
                    </label>
                    <textarea
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      required
                      minLength={20}
                      placeholder="Describe the civic issue, exact spot, and hazard (min 20 characters)..."
                      className="w-full border border-white/30 bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div className="border border-red-500/60 bg-red-950/20 p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-400">
                      <Mail className="h-3.5 w-3.5 text-red-500" />
                      DISPATCH VECTOR: BOROUGH {borough.roman} // WARD {wardNumber}
                    </div>
                    <p className="mt-1 break-words text-[11px] text-zinc-300">
                      PRIMARY: KMC PORTAL SCHEMA &rarr; FALLBACK EMAIL:{' '}
                      <span className="break-all text-white">{targetEmails.join(', ')}</span>
                    </p>
                    <label className="mt-2 flex items-center gap-2 text-[11px] text-zinc-200">
                      <input
                        type="checkbox"
                        checked={preferEmailFallback}
                        onChange={(e) => setPreferEmailFallback(e.target.checked)}
                        className="accent-red-600"
                      />
                      BYPASS PORTAL AND SEND DIRECTLY VIA OFFICIAL KMC EMAIL
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 border-2 border-red-500 bg-red-600 py-3.5 text-xs font-extrabold uppercase tracking-[0.2em] text-white transition hover:border-amber-400 hover:bg-amber-500 hover:text-black disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {submitting
                      ? 'TRANSMITTING TO KOLKATA AUTHORITIES...'
                      : 'TRANSMIT GRIEVANCE NOW'}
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
