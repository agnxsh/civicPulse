'use client';

import type { GrievanceRecord } from '@civicpulse/shared';
import { ExternalLink, FileText, Mail } from 'lucide-react';

interface ReportHistoryProps {
  items: GrievanceRecord[];
}

export function ReportHistory({ items }: ReportHistoryProps) {
  if (items.length === 0) {
    return (
      <div className="cp-bezel p-8 text-center text-xs uppercase tracking-widest text-zinc-400">
        <FileText className="mx-auto mb-3 h-7 w-7 text-amber-400" />
        NO TRANSMISSIONS RECORDED IN THIS SESSION.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div
          key={item.id}
          className="cp-bezel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-extrabold text-amber-400">{item.trackingNumber}</span>
              <span className="border border-white/30 bg-black px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                WARD {item.kmcPayload.wardNo} &bull; {item.kmcPayload.borough}
              </span>
              <span className="border border-red-500/80 bg-red-600/20 px-2 py-0.5 text-[10px] font-bold uppercase text-red-300">
                {item.status.replace(/_/g, ' ')}
              </span>
            </div>
            <h3 className="break-words text-sm font-bold text-white">{item.title}</h3>
            <p className="break-words text-[11px] text-amber-300/90">
              {item.location.streetAddress || item.kmcPayload.communicationAddress}
            </p>
            <p className="break-words text-[10px] text-zinc-400">
              GPS: {item.location.latitude.toFixed(5)}, {item.location.longitude.toFixed(5)} //{' '}
              {item.kmcPayload.departmentName} // ALIAS: {item.reporterDisplayName}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:shrink-0">
            <a
              href={item.whatsappDeepLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 border border-amber-500 bg-amber-500/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-500 hover:text-black sm:w-auto"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              WHATSAPP KMC
            </a>
            {item.mailtoFallbackUrl && (
              <a
                href={item.mailtoFallbackUrl}
                className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 border border-red-500/70 bg-red-950/30 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-red-300 hover:bg-red-600 hover:text-white sm:w-auto"
              >
                <Mail className="h-3.5 w-3.5" />
                EMAIL BACKUP
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
