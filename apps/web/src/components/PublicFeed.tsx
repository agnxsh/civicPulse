'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CIVIC_JURISDICTIONS,
  KMC_DEPARTMENTS,
  type CivicJurisdictionCode,
  type KmcDepartmentCode,
  type PublicFeedItem,
  type Severity,
  type SlaEscalationResponse,
} from '@civicly/shared';
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  ThumbsUp,
  User,
  X,
} from 'lucide-react';
import { apiClient } from '@/lib/api';

interface PublicFeedProps {
  refreshSignal?: number;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatExactTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDeliveryLabel(status: PublicFeedItem['status']): string {
  switch (status) {
    case 'submitted_portal':
      return 'Sent to portal';
    case 'submitted_email_fallback':
      return 'Sent via email';
    case 'simulated_dry_run':
      return 'Preview logged';
    default:
      return 'Saved';
  }
}

export function PublicFeed({ refreshSignal = 0 }: PublicFeedProps) {
  const [items, setItems] = useState<PublicFeedItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'unresolved' | 'resolved'>('all');
  const [counts, setCounts] = useState({ total: 0, resolved: 0, unresolved: 0 });
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  // Before/After comparison slider state per item
  const [sliderPos, setSliderPos] = useState<Record<string, number>>({});
  // Resolution proof drawer state
  const [proofTargetId, setProofTargetId] = useState<string | null>(null);
  const [proofNote, setProofNote] = useState('');
  const [proofImage, setProofImage] = useState<{ base64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' } | null>(null);
  // Escalation / RTI modal state
  const [escalatingId, setEscalatingId] = useState<string | null>(null);
  const [escalationModal, setEscalationModal] = useState<SlaEscalationResponse | null>(null);
  const [copiedRti, setCopiedRti] = useState(false);

  // Feed filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<'all' | KmcDepartmentCode>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [jurisdictionFilter, setJurisdictionFilter] = useState<'all' | CivicJurisdictionCode>('all');
  const [slaOnly, setSlaOnly] = useState(false);
  const [sortBy, setSortBy] = useState<
    'newest' | 'oldest' | 'most_affected' | 'highest_severity' | 'sla_overdue'
  >('newest');
  const [showFilters, setShowFilters] = useState(false);

  const loadFeed = useCallback(
    async (selectedFilter: 'all' | 'unresolved' | 'resolved' = filter) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.listPublicFeed({ filter: selectedFilter, limit: 100 });
        setItems(res.items);
        setCounts({
          total: res.total,
          resolved: res.resolvedCount,
          unresolved: res.unresolvedCount,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load feed');
      } finally {
        setLoading(false);
      }
    },
    [filter],
  );

  useEffect(() => {
    void loadFeed(filter);
  }, [filter, refreshSignal, loadFeed]);

  const handleReopen = async (id: string) => {
    setUpdatingId(id);
    setError(null);
    try {
      await apiClient.updateResolutionStatus(id, {
        resolutionStatus: 'unresolved',
        action: 'reopen',
        mimeType: 'image/jpeg',
      });
      await loadFeed(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmFixed = async (id: string) => {
    setUpdatingId(id);
    setError(null);
    try {
      await apiClient.updateResolutionStatus(id, {
        resolutionStatus: 'in_progress',
        action: 'confirm_resolved',
        mimeType: 'image/jpeg',
      });
      await loadFeed(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm resolution');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSubmitProof = async (id: string) => {
    if (!proofImage) {
      setError('Please select an After photo to verify resolution.');
      return;
    }
    setUpdatingId(id);
    setError(null);
    try {
      await apiClient.updateResolutionStatus(id, {
        resolutionStatus: 'resolved',
        action: 'submit_proof',
        afterImageBase64: proofImage.base64,
        mimeType: proofImage.mimeType,
        note: proofNote.trim() || undefined,
      });
      setProofTargetId(null);
      setProofImage(null);
      setProofNote('');
      await loadFeed(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit resolution proof');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleEndorse = async (id: string) => {
    setUpdatingId(id);
    setError(null);
    try {
      await apiClient.endorseGrievance(id, { mimeType: 'image/jpeg' });
      await loadFeed(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not endorse report');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleEscalate = async (id: string) => {
    setEscalatingId(id);
    setError(null);
    try {
      const res = await apiClient.escalateGrievance(id);
      setEscalationModal(res);
      await loadFeed(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not escalate report');
    } finally {
      setEscalatingId(null);
    }
  };

  const handleProofFileChange = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const mime =
        file.type === 'image/png'
          ? 'image/png'
          : file.type === 'image/webp'
            ? 'image/webp'
            : 'image/jpeg';
      setProofImage({ base64: String(reader.result || ''), mimeType: mime });
    };
    reader.readAsDataURL(file);
  };

  const activeFilterCount =
    (deptFilter !== 'all' ? 1 : 0) +
    (severityFilter !== 'all' ? 1 : 0) +
    (jurisdictionFilter !== 'all' ? 1 : 0) +
    (slaOnly ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sevRank: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1 };

    const matching = items.filter((item) => {
      if (deptFilter !== 'all' && item.departmentCode !== deptFilter) return false;
      if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
      const jCode = item.jurisdictionCode ?? item.location.jurisdictionCode ?? 'KMC';
      if (jurisdictionFilter !== 'all' && jCode !== jurisdictionFilter) return false;
      if (slaOnly && !item.slaBreached) return false;
      if (q) {
        const hay = [
          item.title,
          item.description,
          item.trackingNumber,
          item.departmentName,
          item.complaintSubcategory,
          item.location.streetAddress,
          item.location.addressText,
          item.location.landmark,
          item.location.locality,
          item.location.wardNumber ? `ward ${item.location.wardNumber}` : '',
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...matching].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'most_affected':
          return (
            (b.endorsementCount ?? 1) - (a.endorsementCount ?? 1) ||
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        case 'highest_severity':
          return (
            sevRank[b.severity] - sevRank[a.severity] ||
            (b.endorsementCount ?? 1) - (a.endorsementCount ?? 1)
          );
        case 'sla_overdue':
          return (
            Number(Boolean(b.slaBreached)) - Number(Boolean(a.slaBreached)) ||
            sevRank[b.severity] - sevRank[a.severity] ||
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          );
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [items, searchQuery, deptFilter, severityFilter, jurisdictionFilter, slaOnly, sortBy]);

  const clearAllFilters = () => {
    setSearchQuery('');
    setDeptFilter('all');
    setSeverityFilter('all');
    setJurisdictionFilter('all');
    setSlaOnly(false);
    setSortBy('newest');
  };

  return (
    <div className="space-y-4">
      {/* Filter & Refresh Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All (${counts.total})`],
              ['unresolved', `Unresolved (${counts.unresolved})`],
              ['resolved', `Resolved (${counts.resolved})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                filter === key
                  ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                  : 'border border-zinc-200 bg-white text-zinc-600 hover:border-emerald-500 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadFeed(filter)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-emerald-500' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Search, Sort & Filter Controls */}
      <div className="cp-card space-y-2.5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ward, street, issue, or ID..."
              className="cp-input py-2 pl-8 text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative">
              <ArrowUpDown className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-500" />
              <select
                aria-label="Sort reports"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="cp-input py-2 pl-8 pr-6 text-xs font-semibold"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="most_affected">Most affected</option>
                <option value="highest_severity">Highest priority</option>
                <option value="sla_overdue">SLA overdue first</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                showFilters || activeFilterCount > 0
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="grid gap-2 border-t border-zinc-200/80 pt-2.5 dark:border-zinc-800 sm:grid-cols-4">
            <select
              aria-label="Filter by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as 'all' | KmcDepartmentCode)}
              className="cp-input py-1.5 text-xs"
            >
              <option value="all">All departments</option>
              {Object.values(KMC_DEPARTMENTS).map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | Severity)}
              className="cp-input py-1.5 text-xs"
            >
              <option value="all">All priorities</option>
              <option value="critical">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            <select
              aria-label="Filter by civic authority"
              value={jurisdictionFilter}
              onChange={(e) =>
                setJurisdictionFilter(e.target.value as 'all' | CivicJurisdictionCode)
              }
              className="cp-input py-1.5 text-xs"
            >
              <option value="all">All authorities</option>
              {Object.values(CIVIC_JURISDICTIONS).map((j) => (
                <option key={j.code} value={j.code}>
                  {j.shortName}
                </option>
              ))}
            </select>

            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={slaOnly}
                  onChange={(e) => setSlaOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-emerald-500"
                />
                SLA breached
              </label>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="cp-card p-10 text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Loading latest reports...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="cp-card space-y-2 p-10 text-center">
          <p className="text-sm font-bold text-zinc-900 dark:text-white">
            {activeFilterCount > 0
              ? 'No reports match your filters'
              : filter === 'resolved'
                ? 'No resolved reports yet'
                : filter === 'unresolved'
                  ? 'No unresolved reports right now'
                  : 'No reports in the feed yet'}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {activeFilterCount > 0
              ? 'Try clearing or adjusting your search, department, or priority filters.'
              : 'Submitted reports from Greater Kolkata will appear here with location, time, and status.'}
          </p>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-2 inline-flex rounded-xl bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const jCode = item.jurisdictionCode ?? item.location.jurisdictionCode ?? 'KMC';
            const jInfo = CIVIC_JURISDICTIONS[jCode];
            const isResolved = item.resolutionStatus === 'resolved';
            const isInProgress = item.resolutionStatus === 'in_progress';
            const photoSrc = failedPhotoIds[item.id]
              ? undefined
              : item.photoUrl || item.imagePreviewDataUrl;
            const afterPhotoSrc =
              item.resolutionProof?.afterPhotoUrl || item.resolutionProof?.afterImagePreviewDataUrl;
            const sliderValue = sliderPos[item.id] ?? 50;
            const mapsUrl = `https://www.google.com/maps?q=${item.location.latitude},${item.location.longitude}`;
            const streetText =
              item.location.streetAddress ||
              item.location.addressText ||
              item.location.locality ||
              jInfo.regionLabel;

            return (
              <article key={item.id} className="cp-card overflow-hidden">
                {photoSrc && (
                  <div className="relative h-60 w-full select-none bg-zinc-100 dark:bg-zinc-950">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoSrc}
                      alt={item.title}
                      loading="lazy"
                      onError={() =>
                        setFailedPhotoIds((prev) =>
                          prev[item.id] ? prev : { ...prev, [item.id]: true },
                        )
                      }
                      className="h-full w-full object-cover"
                    />
                    {afterPhotoSrc && (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={afterPhotoSrc}
                          alt="After resolution"
                          style={{ clipPath: `inset(0 0 0 ${sliderValue}%)` }}
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                        <div
                          style={{ left: `${sliderValue}%` }}
                          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
                        />
                        <span className="pointer-events-none absolute bottom-9 left-3 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
                          Before
                        </span>
                        <span className="pointer-events-none absolute bottom-9 right-3 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
                          After
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={sliderValue}
                          aria-label="Before and after comparison slider"
                          onChange={(e) =>
                            setSliderPos((prev) => ({
                              ...prev,
                              [item.id]: Number(e.target.value),
                            }))
                          }
                          className="absolute bottom-2 left-3 right-3 z-10 accent-emerald-500"
                        />
                      </>
                    )}
                    <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold shadow-sm backdrop-blur-md ${
                          isResolved
                            ? 'bg-emerald-500 text-white'
                            : isInProgress
                              ? 'bg-emerald-500 text-zinc-950'
                              : 'bg-zinc-900/85 text-white'
                        }`}
                      >
                        {isResolved ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {isResolved ? 'Resolved' : isInProgress ? 'In progress' : 'Unresolved'}
                      </span>
                      <span className="rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold capitalize text-white backdrop-blur-md">
                        {item.severity === 'critical' ? 'Urgent' : item.severity}
                      </span>
                      {item.slaBreached && !isResolved && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                          <AlertTriangle className="h-3 w-3" />
                          SLA Breached
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-3.5 p-4 sm:p-5">
                  {/* Top metadata row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {item.trackingNumber}
                      </span>
                      <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {jCode === 'KMC' && item.location.wardNumber
                          ? `Ward ${item.location.wardNumber} · KMC`
                          : jInfo.shortName}
                      </span>
                      {!photoSrc && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isResolved
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {isResolved ? 'Resolved' : isInProgress ? 'In progress' : 'Unresolved'}
                        </span>
                      )}
                    </div>
                    <span
                      title={formatExactTime(item.createdAt)}
                      className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                    >
                      {formatRelativeTime(item.createdAt)} · {formatExactTime(item.createdAt)}
                    </span>
                  </div>

                  {/* Title & full description */}
                  <div>
                    <h3 className="text-base font-extrabold leading-snug text-zinc-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                      {item.description}
                    </p>
                  </div>

                  {/* Exact location details */}
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="break-words font-semibold text-zinc-900 dark:text-white">
                          {streetText}
                        </p>
                        {item.location.landmark && item.location.landmark !== streetText && (
                          <p className="break-words text-[11px] text-zinc-600 dark:text-zinc-400">
                            Landmark: {item.location.landmark}
                          </p>
                        )}
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          GPS: {item.location.latitude.toFixed(5)}, {item.location.longitude.toFixed(5)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Department, Reporter & Resolution meta */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>
                      <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {item.departmentName}
                      </strong>{' '}
                      · {item.complaintSubcategory}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3 w-3 text-emerald-500" />
                      {item.reporterDisplayName}
                    </span>
                    <span>{formatDeliveryLabel(item.status)}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                      <ThumbsUp className="h-3 w-3" />
                      {item.endorsementCount ?? 1} affected
                    </span>
                    {item.resolutionProof?.aiVerificationReason && (
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        AI Verified: {item.resolutionProof.aiVerificationReason}
                      </span>
                    )}
                    {isResolved && item.resolvedAt && (
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Resolved {formatExactTime(item.resolvedAt)}
                      </span>
                    )}
                  </div>

                  {/* Inline Resolution Proof uploader */}
                  {proofTargetId === item.id && !isResolved && (
                    <div className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-zinc-900 dark:text-white">
                          Upload After-Photo Proof (Vision AI Verified)
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setProofTargetId(null);
                            setProofImage(null);
                          }}
                          className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => handleProofFileChange(e.target.files?.[0])}
                        className="block w-full text-[11px] text-zinc-600 dark:text-zinc-300"
                      />
                      <input
                        type="text"
                        value={proofNote}
                        onChange={(e) => setProofNote(e.target.value)}
                        placeholder="Optional note (e.g. Pothole filled & tarred today)"
                        className="cp-input"
                      />
                      <button
                        type="button"
                        disabled={updatingId === item.id || !proofImage}
                        onClick={() => void handleSubmitProof(item.id)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-600 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {updatingId === item.id ? 'Verifying...' : 'Verify & Mark Resolved'}
                      </button>
                    </div>
                  )}

                  {/* Actions: Me Too + Proof / Confirm + Escalate + Maps + Portal */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
                    {!isResolved && (
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => void handleEndorse(item.id)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Me Too ({item.endorsementCount ?? 1})
                      </button>
                    )}

                    {isResolved ? (
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => void handleReopen(item.id)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Mark unresolved
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={updatingId === item.id}
                          onClick={() =>
                            setProofTargetId((prev) => (prev === item.id ? null : item.id))
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-600 disabled:opacity-50"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          After Photo
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === item.id}
                          onClick={() => void handleConfirmFixed(item.id)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirm Fixed ({item.communityConfirmations ?? 0}/2)
                        </button>
                        {item.slaBreached && (
                          <button
                            type="button"
                            disabled={escalatingId === item.id}
                            onClick={() => void handleEscalate(item.id)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {escalatingId === item.id ? 'Escalating...' : 'Escalate / RTI'}
                          </button>
                        )}
                      </>
                    )}

                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      <MapPin className="h-3.5 w-3.5 text-emerald-500" />
                      Maps
                    </a>

                    <a
                      href={item.officialPortalUrl || jInfo.portalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Portal
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {escalationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="cp-card max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
                SLA Escalation &amp; RTI Draft ({escalationModal.trackingNumber})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEscalationModal(null);
                  setCopiedRti(false);
                }}
                className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              {escalationModal.emailAttempt.message}
            </p>
            <textarea
              readOnly
              rows={10}
              value={escalationModal.rtiDraftText}
              className="cp-input font-mono text-[11px]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard?.writeText(escalationModal.rtiDraftText).catch(() => {});
                  setCopiedRti(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-zinc-950"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedRti ? 'Copied RTI Draft' : 'Copy RTI Draft'}
              </button>
              <a
                href={escalationModal.commissionerMailtoUrl}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
              >
                Email Commissioner
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
