'use client';

import { CIVIC_JURISDICTIONS, type GrievanceRecord } from '@civicly/shared';
import { ExternalLink, FileText, Mail } from 'lucide-react';

interface ReportHistoryProps {
  items: GrievanceRecord[];
}

export function ReportHistory({ items }: ReportHistoryProps) {
  if (items.length === 0) {
    return (
      <div className="cp-card p-10 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <FileText className="h-6 w-6" />
        </div>
        <p className="text-sm font-bold text-zinc-900 dark:text-white">No reports yet</p>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Reports you submit in this session will show up here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const jCode = item.jurisdictionCode ?? item.location.jurisdictionCode ?? 'KMC';
        const jInfo = CIVIC_JURISDICTIONS[jCode];
        return (
          <div
            key={item.id}
            className="cp-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {item.trackingNumber}
                </span>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  {jCode === 'KMC' ? `Ward ${item.kmcPayload.wardNo} · KMC` : jInfo.shortName}
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                  {item.status.replace(/_/g, ' ')}
                </span>
              </div>
              <h3 className="break-words text-sm font-bold text-zinc-900 dark:text-white">
                {item.title}
              </h3>
              <p className="break-words text-xs text-zinc-600 dark:text-zinc-400">
                {item.location.streetAddress || item.kmcPayload.communicationAddress}
              </p>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                {item.kmcPayload.departmentName} · {item.reporterDisplayName}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:shrink-0">
              <a
                href={item.officialPortalUrl || jInfo.portalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 sm:w-auto"
              >
                <ExternalLink className="h-3.5 w-3.5 text-emerald-500" />
                Portal
              </a>
              <a
                href={item.whatsappDeepLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 sm:w-auto"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                WhatsApp
              </a>
              {item.mailtoFallbackUrl && (
                <a
                  href={item.mailtoFallbackUrl}
                  className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 sm:w-auto"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
