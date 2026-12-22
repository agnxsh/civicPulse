'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CIVIC_JURISDICTIONS,
  type PublicFeedItem,
  type ResolutionStatus,
} from '@civicpulse/shared';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  RefreshCw,
  RotateCcw,
  User,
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

  const loadFeed = useCallback(
    async (selectedFilter: 'all' | 'unresolved' | 'resolved' = filter) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.listPublicFeed({ filter: selectedFilter, limit: 50 });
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

  const handleSetResolution = async (id: string, nextStatus: ResolutionStatus) => {
    setUpdatingId(id);
    setError(null);
    try {
      const { item } = await apiClient.updateResolutionStatus(id, nextStatus);
      setItems((prev) => {
        const updated = prev.map((it) => (it.id === id ? item : it));
        if (filter === 'resolved') return updated.filter((it) => it.resolutionStatus === 'resolved');
        if (filter === 'unresolved') return updated.filter((it) => it.resolutionStatus !== 'resolved');
        return updated;
      });
      await loadFeed(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status');
    } finally {
      setUpdatingId(null);
    }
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
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'border border-zinc-200 bg-white text-zinc-600 hover:border-amber-500 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white'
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
          className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-amber-500 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          Refresh
        </button>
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
      ) : items.length === 0 ? (
        <div className="cp-card p-10 text-center">
          <p className="text-sm font-bold text-zinc-900 dark:text-white">
            {filter === 'resolved'
              ? 'No resolved reports yet'
              : filter === 'unresolved'
                ? 'No unresolved reports right now'
                : 'No reports in the feed yet'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Submitted reports from Greater Kolkata will appear here with location, time, and status.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const jCode = item.jurisdictionCode ?? item.location.jurisdictionCode ?? 'KMC';
            const jInfo = CIVIC_JURISDICTIONS[jCode];
            const isResolved = item.resolutionStatus === 'resolved';
            const isInProgress = item.resolutionStatus === 'in_progress';
            const photoSrc = failedPhotoIds[item.id]
              ? undefined
              : item.photoUrl || item.imagePreviewDataUrl;
            const mapsUrl = `https://www.google.com/maps?q=${item.location.latitude},${item.location.longitude}`;
            const streetText =
              item.location.streetAddress ||
              item.location.addressText ||
              item.location.locality ||
              jInfo.regionLabel;

            return (
              <article key={item.id} className="cp-card overflow-hidden">
                {photoSrc && (
                  <div className="relative h-60 w-full bg-zinc-100 dark:bg-zinc-950">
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
                    <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold shadow-sm backdrop-blur-md ${
                          isResolved
                            ? 'bg-emerald-500 text-white'
                            : isInProgress
                              ? 'bg-amber-500 text-zinc-950'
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
                    </div>
                  </div>
                )}

                <div className="space-y-3.5 p-4 sm:p-5">
                  {/* Top metadata row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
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
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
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
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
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
                      <User className="h-3 w-3 text-amber-500" />
                      {item.reporterDisplayName}
                    </span>
                    <span>{formatDeliveryLabel(item.status)}</span>
                    {isResolved && item.resolvedAt && (
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Resolved {formatExactTime(item.resolvedAt)}
                      </span>
                    )}
                  </div>

                  {/* Actions: Resolution toggle + Maps + Portal */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
                    {isResolved ? (
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => void handleSetResolution(item.id, 'unresolved')}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-amber-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Mark unresolved
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => void handleSetResolution(item.id, 'resolved')}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-600 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark resolved
                      </button>
                    )}

                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      <MapPin className="h-3.5 w-3.5 text-amber-500" />
                      Maps
                    </a>

                    <a
                      href={item.officialPortalUrl || jInfo.portalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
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
    </div>
  );
}
