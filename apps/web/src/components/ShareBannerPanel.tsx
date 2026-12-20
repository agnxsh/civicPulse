'use client';

import { useEffect, useState } from 'react';
import type { GrievanceRecord } from '@civicpulse/shared';
import { Copy, Download, Instagram, MessageCircle, Sparkles } from 'lucide-react';
import {
  buildSocialShareCaption,
  generateCivicPulseBanner,
  type BannerFormat,
  type GeneratedBanner,
} from '@/lib/bannerGenerator';

interface ShareBannerPanelProps {
  record: GrievanceRecord;
  imageSource: string;
}

export function ShareBannerPanel({ record, imageSource }: ShareBannerPanelProps) {
  const [format, setFormat] = useState<BannerFormat>('feed');
  const [banner, setBanner] = useState<GeneratedBanner | null>(null);
  const [rendering, setRendering] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    generateCivicPulseBanner(record, imageSource, format)
      .then((res) => {
        if (!cancelled) {
          setBanner(res);
          setRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [record, imageSource, format]);

  const caption = buildSocialShareCaption(record);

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
    let activeBanner = banner;
    const desiredFormat: BannerFormat = platform === 'instagram' ? format : 'feed';

    if (!activeBanner || (platform === 'whatsapp' && format !== 'feed')) {
      activeBanner = await generateCivicPulseBanner(record, imageSource, desiredFormat);
      if (platform === 'whatsapp' && format !== 'feed') setFormat('feed');
      setBanner(activeBanner);
    }

    // Copy caption automatically so pasting into Instagram Story/Post or WhatsApp is 1 tap
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(caption).catch(() => {});
    }

    // Use native OS Share Sheet with the actual CivicPulse Banner PNG file!
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      navigator.canShare?.({ files: [activeBanner.file] })
    ) {
      try {
        await navigator.share({
          files: [activeBanner.file],
          title: `CivicPulse Kolkata — ${record.trackingNumber}`,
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

    // Desktop / non-WebShare fallback: download the high-res banner PNG & copy caption
    triggerDownload(activeBanner);
    if (platform === 'whatsapp') {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(caption)}`,
        '_blank',
        'noopener,noreferrer',
      );
      setStatusMsg('Downloaded CivicPulse banner PNG & opened WhatsApp (attach downloaded image).');
    } else {
      setStatusMsg(
        'Downloaded CivicPulse banner PNG & copied caption! Open Instagram and post from your Photos.',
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
    <div className="space-y-3 border-2 border-amber-500/80 bg-black p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-amber-400">
            <Sparkles className="h-3.5 w-3.5 text-red-500" />
            SHARE CIVICPULSE BANNER (APPROX LOCATION)
          </p>
          <p className="mt-0.5 text-[10px] text-zinc-400">
            AUTO-GENERATED BRANDED CARD WITH PRIVACY-SAFE APPROX LOCATION FOR WHATSAPP &amp;
            INSTAGRAM.
          </p>
        </div>

        <div className="grid grid-cols-2 border border-amber-500/60 bg-[#07070b] p-0.5 text-[10px] font-bold uppercase">
          <button
            type="button"
            onClick={() => setFormat('feed')}
            className={`px-2.5 py-1.5 ${
              format === 'feed' ? 'bg-amber-500 text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            4:5 FEED / WA
          </button>
          <button
            type="button"
            onClick={() => setFormat('story')}
            className={`px-2.5 py-1.5 ${
              format === 'story' ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            9:16 IG STORY
          </button>
        </div>
      </div>

      <div className="flex justify-center border border-white/15 bg-[#050507] p-2">
        {rendering || !banner ? (
          <div className="py-12 text-xs uppercase tracking-widest text-amber-400">
            RENDERING CIVICPULSE BANNER...
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={banner.dataUrl}
            alt="CivicPulse branded share banner"
            className="max-h-[420px] w-auto border border-amber-500/50 object-contain"
          />
        )}
      </div>

      {statusMsg && (
        <div className="border border-amber-400 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void shareBannerTo('whatsapp')}
          disabled={rendering}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-amber-400 bg-amber-500 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-black hover:border-white hover:bg-white disabled:opacity-50"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          SHARE BANNER ON WHATSAPP
        </button>

        <button
          type="button"
          onClick={() => void shareBannerTo('instagram')}
          disabled={rendering}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 border-2 border-red-500 bg-red-600 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:border-amber-400 hover:bg-amber-500 hover:text-black disabled:opacity-50"
        >
          <Instagram className="h-4 w-4 shrink-0" />
          SHARE BANNER ON INSTAGRAM
        </button>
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
  );
}
