'use client';

import { useEffect, useRef, useState } from 'react';
import type { ScorecardsResponse } from '@civicly/shared';
import { AlertTriangle, BarChart3, CheckCircle2, Clock, RefreshCw, ThumbsUp } from 'lucide-react';
import { apiClient } from '@/lib/api';

export function ScorecardsView() {
  const [data, setData] = useState<ScorecardsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<import('leaflet').Map | null>(null);

  const loadScorecards = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getScorecards();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load scorecards');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadScorecards();
  }, []);

  useEffect(() => {
    if (!data || !mapContainerRef.current) return;
    let cancelled = false;

    const initMap = async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !mapContainerRef.current) return;

      if (!document.getElementById('leaflet-css-cdn')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css-cdn';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }

      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      const map = L.map(mapContainerRef.current, {
        center: [22.555, 88.36],
        zoom: 12,
        scrollWheelZoom: false,
      });
      mapInstanceRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(map);

      for (const spot of data.hotspots) {
        const isResolved = spot.resolutionStatus === 'resolved';
        const color = isResolved
          ? '#10b981'
          : spot.severity === 'critical'
            ? '#ef4444'
            : spot.severity === 'high'
              ? '#f97316'
              : '#10b981';

        L.circleMarker([spot.latitude, spot.longitude], {
          radius: Math.min(22, 7 + spot.weight * 2),
          color,
          fillColor: color,
          fillOpacity: isResolved ? 0.35 : 0.65,
          weight: 2,
        })
          .bindPopup(
            `<strong>${spot.title}</strong><br/>${
              spot.wardNumber ? `Ward ${spot.wardNumber}` : spot.jurisdictionCode ?? 'Kolkata'
            } &bull; ${spot.departmentCode}<br/>${spot.endorsementCount} citizen(s) affected &bull; ${spot.resolutionStatus}`,
          )
          .addTo(map);
      }
    };

    void initMap();
    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [data]);

  if (loading && !data) {
    return (
      <div className="cp-card p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Loading Ward &amp; Borough accountability scorecards...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="cp-card space-y-3 p-6 text-center text-xs text-rose-600 dark:text-rose-400">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => void loadScorecards()}
          className="rounded-xl bg-emerald-500 px-4 py-2 font-bold text-zinc-950"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-emerald-500" />
          <h2 className="text-sm font-extrabold text-zinc-900 dark:text-white">
            Kolkata Civic Scorecards &amp; Hotspot Map
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadScorecards()}
          className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold text-zinc-700 hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="cp-card p-3.5">
          <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Total Reports</p>
          <p className="mt-1 text-xl font-extrabold text-zinc-900 dark:text-white">
            {data.summary.totalReports}
          </p>
        </div>
        <div className="cp-card p-3.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3 w-3" /> Resolved
          </p>
          <p className="mt-1 text-xl font-extrabold text-zinc-900 dark:text-white">
            {data.summary.resolvedReports}
          </p>
        </div>
        <div className="cp-card p-3.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
            <AlertTriangle className="h-3 w-3" /> SLA Breached
          </p>
          <p className="mt-1 text-xl font-extrabold text-zinc-900 dark:text-white">
            {data.summary.slaBreachedCount}
          </p>
        </div>
        <div className="cp-card p-3.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            <Clock className="h-3 w-3" /> Avg Fix Time
          </p>
          <p className="mt-1 text-xl font-extrabold text-zinc-900 dark:text-white">
            {data.summary.avgResolutionHours !== null ? `${data.summary.avgResolutionHours}h` : '—'}
          </p>
        </div>
      </div>

      {/* Interactive Hotspot Map */}
      <div className="cp-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5 text-xs dark:border-zinc-800">
          <span className="font-bold text-zinc-900 dark:text-white">
            Unresolved Hotspot Clusters
          </span>
          <span className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-500" /> Critical
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" /> Unresolved
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" /> Resolved
          </span>
        </div>
        <div ref={mapContainerRef} className="h-72 w-full bg-zinc-100 dark:bg-zinc-900" />
      </div>

      {/* Ward & Borough Leaderboard */}
      <div className="cp-card overflow-hidden">
        <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h3 className="text-xs font-extrabold text-zinc-900 dark:text-white">
            Ward &amp; Borough Accountability Leaderboard
          </h3>
        </div>
        <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
          {data.wards.slice(0, 12).map((w) => (
            <div key={w.key} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-zinc-900 dark:text-white">
                  {w.wardNumber
                    ? `Ward ${w.wardNumber}${w.boroughRoman ? ` (Borough ${w.boroughRoman})` : ''} · ${w.jurisdictionName}`
                    : w.jurisdictionName}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>{w.total} total</span>
                  <span className="text-emerald-600 dark:text-emerald-400">{w.resolved} fixed</span>
                  <span className="text-emerald-600 dark:text-emerald-400">{w.unresolved} open</span>
                  <span className="inline-flex items-center gap-0.5">
                    <ThumbsUp className="h-3 w-3" /> {w.endorsements}
                  </span>
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-bold text-zinc-900 dark:text-white">
                  {w.avgResolutionHours !== null ? `${w.avgResolutionHours}h avg` : 'Pending'}
                </p>
                {w.slaBreachedCount > 0 && (
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    {w.slaBreachedCount} SLA overdue
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Department Performance */}
      <div className="cp-card overflow-hidden">
        <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h3 className="text-xs font-extrabold text-zinc-900 dark:text-white">
            Department SLA &amp; Resolution Times
          </h3>
        </div>
        <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
          {data.departments.map((d) => (
            <div key={d.departmentCode} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
              <div>
                <p className="font-bold text-zinc-900 dark:text-white">{d.departmentName}</p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Target SLA: {d.slaHours}h &bull; {d.resolved}/{d.total} resolved
                </p>
              </div>
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-bold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                {d.avgResolutionHours !== null ? `${d.avgResolutionHours}h avg` : '—'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
