'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Instagram, MessageCircle } from 'lucide-react';
import {
  generateCiviclyBanner,
  type BannerFormat,
  type BannerShareInput,
  type GeneratedBanner,
} from '@/lib/bannerGenerator';

interface ShareBannerPanelProps {
  data: BannerShareInput;
  imageSource: string;
  defaultExpanded?: boolean;
}

export function ShareBannerPanel({
  data,
  imageSource,
  defaultExpanded = true,
}: ShareBannerPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [format, setFormat] = useState<BannerFormat>('feed');
  const [banner, setBanner] = useState<GeneratedBanner | null>(null);
  const [rendering, setRendering] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const renderKey = [
    data.trackingNumber ?? '',
    data.title,
    data.description ?? '',
    data.departmentCode,
    data.severity,
    data.wardNumber,
    data.locality ?? '',
    data.authorityName ?? '',
    data.latitude.toFixed(3),
    data.longitude.toFixed(3),
    format,
    imageSource.slice(0, 64),
  ].join('|');

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    setRendering(true);
    const timer = setTimeout(() => {
      generateCiviclyBanner(data, imageSource, format)
        .then((res) => {
          if (!cancelled) {
            setBanner(res);
            setRendering(false);
          }
        })
        .catch(() => {
          if (!cancelled) setRendering(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, renderKey]);

  const triggerDownload = (target: GeneratedBanner) => {
    const a = document.createElement('a');
    a.href = target.dataUrl;
    a.download = target.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const shareBannerTo = async (platform: 'whatsapp' | 'instagram') => {
    setStatusMsg(null);
    const desiredFormat: BannerFormat =
      platform === 'instagram' ? 'story' : expanded ? format : 'feed';
    setRendering(true);
    let activeBanner = banner;
    try {
      if (!activeBanner || format !== desiredFormat) {
        activeBanner = await generateCiviclyBanner(data, imageSource, desiredFormat);
        if (format !== desiredFormat) setFormat(desiredFormat);
        setBanner(activeBanner);
      }
    } finally {
      setRendering(false);
    }
    if (!activeBanner) return;

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      navigator.canShare?.({ files: [activeBanner.file] })
    ) {
      try {
        await navigator.share({
          files: [activeBanner.file],
        });
        setStatusMsg(
          platform === 'instagram'
            ? 'Story ready — select Instagram.'
            : 'Image ready — select WhatsApp.',
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    triggerDownload(activeBanner);
    setStatusMsg(
      platform === 'instagram'
        ? 'Saved 9:16 Story PNG. Open Instagram to post.'
        : 'Saved PNG. Share it in WhatsApp.',
    );
  };

  return (
    <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-zinc-900 dark:text-white">Share image</p>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          {expanded ? 'Hide' : 'Preview'}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void shareBannerTo('whatsapp')}
          disabled={rendering}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          WhatsApp
        </button>

        <button
          type="button"
          onClick={() => void shareBannerTo('instagram')}
          disabled={rendering}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-900 shadow-sm transition hover:border-emerald-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
        >
          <Instagram className="h-4 w-4 shrink-0 text-emerald-500" />
          Instagram Story
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}

      {expanded && (
        <div className="space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setFormat('feed')}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 transition ${
                format === 'feed'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              4:5 Post
            </button>
            <button
              type="button"
              onClick={() => setFormat('story')}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 transition ${
                format === 'story'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              9:16 Story
            </button>
          </div>

          <div className="flex justify-center rounded-xl bg-zinc-100 p-2 dark:bg-zinc-950">
            {rendering || !banner ? (
              <div className="py-10 text-xs font-medium text-zinc-500">Generating preview...</div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={banner.dataUrl}
                alt="Civicly share preview"
                className={`w-auto rounded-xl object-contain shadow-sm ${
                  format === 'story' ? 'aspect-[9/16] max-h-[440px]' : 'aspect-[4/5] max-h-[380px]'
                }`}
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => banner && triggerDownload(banner)}
            disabled={!banner}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 transition hover:border-emerald-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <Download className="h-3.5 w-3.5" />
            Save image
          </button>
        </div>
      )}
    </div>
  );
}
