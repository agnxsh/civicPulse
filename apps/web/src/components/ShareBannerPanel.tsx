'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Download, Instagram, MessageCircle, Sparkles } from 'lucide-react';
import {
  buildSocialShareCaption,
  generateCivicPulseBanner,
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
      generateCivicPulseBanner(data, imageSource, format)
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

  const caption = buildSocialShareCaption(data);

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
    const desiredFormat: BannerFormat = platform === 'instagram' ? format : 'feed';
    setRendering(true);
    let activeBanner = banner;
    try {
      if (!activeBanner || (platform === 'whatsapp' && format !== 'feed')) {
        activeBanner = await generateCivicPulseBanner(data, imageSource, desiredFormat);
        if (platform === 'whatsapp' && format !== 'feed') setFormat('feed');
        setBanner(activeBanner);
      }
    } finally {
      setRendering(false);
    }
    if (!activeBanner) return;

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(caption).catch(() => {});
    }

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      navigator.canShare?.({ files: [activeBanner.file] })
    ) {
      try {
        await navigator.share({
          files: [activeBanner.file],
          title: `CivicPulse Kolkata — Ward ${data.wardNumber}`,
          text: caption,
        });
        setStatusMsg(
          platform === 'instagram'
            ? 'Banner sent to Share Sheet — select Instagram Story or Feed (caption copied!).'
            : 'Banner sent to Share Sheet — select WhatsApp (caption + approx location attached!).',
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    triggerDownload(activeBanner);
    if (platform === 'whatsapp') {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(caption)}`,
        '_blank',
        'noopener,noreferrer',
      );
      setStatusMsg('Downloaded CivicPulse banner PNG & opened WhatsApp.');
    } else {
      setStatusMsg(
        'Downloaded CivicPulse banner PNG & copied caption! Open Instagram and post from Photos.',
      );
    }
  };

  const handleCopyCaption = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(caption).catch(() => {});
      setStatusMsg('Copied CivicPulse caption + approx location + hashtags!');
    }
  };

  return (
    <div className="space-y-3 border-2 border-amber-500/80 bg-black p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-400">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-red-500" />
            SHARE CIVICPULSE BANNER (WA / IG)
          </p>
          <p className="mt-0.5 text-[10px] text-zinc-400">
            BRANDED IMAGE WITH PRIVACY-SAFE APPROX LOCATION — SHARE NOW OR AFTER SUBMITTING.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex shrink-0 items-center gap-1 border border-white/30 bg-[#07070b] px-2.5 py-1.5 text-[10px] font-bold uppercase text-white hover:border-amber-400 hover:text-amber-300"
        >
          {expanded ? 'HIDE' : 'PREVIEW'}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Instant Share Buttons Always Available Right Away */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void shareBannerTo('whatsapp')}
          disabled={rendering}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-amber-400 bg-amber-500 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-black hover:border-white hover:bg-white disabled:opacity-50"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          SHARE ON WHATSAPP
        </button>

        <button
          type="button"
          onClick={() => void shareBannerTo('instagram')}
          disabled={rendering}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-red-500 bg-red-600 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:border-amber-400 hover:bg-amber-500 hover:text-black disabled:opacity-50"
        >
          <Instagram className="h-4 w-4 shrink-0" />
          SHARE ON INSTAGRAM
        </button>
      </div>

      {statusMsg && (
        <div className="border border-amber-400 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
          {statusMsg}
        </div>
      )}

      {expanded && (
        <div className="space-y-3 border-t border-white/15 pt-3">
          <div className="grid grid-cols-2 border border-amber-500/60 bg-[#07070b] p-0.5 text-[10px] font-bold uppercase">
            <button
              type="button"
              onClick={() => setFormat('feed')}
              className={`min-h-[36px] px-2.5 py-1.5 ${
                format === 'feed' ? 'bg-amber-500 text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              4:5 FEED / WA
            </button>
            <button
              type="button"
              onClick={() => setFormat('story')}
              className={`min-h-[36px] px-2.5 py-1.5 ${
                format === 'story' ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              9:16 IG STORY
            </button>
          </div>

          <div className="flex justify-center border border-white/15 bg-[#050507] p-2">
            {rendering || !banner ? (
              <div className="py-10 text-xs uppercase tracking-widest text-amber-400">
                RENDERING CIVICPULSE BANNER...
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={banner.dataUrl}
                alt="CivicPulse branded share banner"
                className="max-h-[400px] w-auto border border-amber-500/50 object-contain"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => banner && triggerDownload(banner)}
              disabled={!banner}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 border border-white/40 bg-black px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white hover:border-amber-400 hover:text-amber-300 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              SAVE PNG
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 border border-white/40 bg-black px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white hover:border-amber-400 hover:text-amber-300"
            >
              <Copy className="h-3.5 w-3.5" />
              COPY CAPTION
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
