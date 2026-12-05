import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';

export interface ActivePublicAd {
  id: string;
  title: string;
  description: string;
  placementId: string;
  mediaUrl: string;
  mediaType: 'image' | 'gif' | 'video';
  targetUrl: string;
  priority: number;
  frequencyCapPerUser: number;
  deviceTargeting: { desktop: boolean; tablet: boolean; mobile: boolean };
  autoplayVideo: boolean;
  mutedVideo: boolean;
  advertiserName: string;
}

interface ActiveAdsResponse {
  ads: ActivePublicAd[];
  placements: Array<{ id: string; rotationMode: 'equal' | 'priority' | 'weighted'; active: boolean }>;
  popupDelaySeconds: number;
  announcements: Array<{ id: string; title: string; message: string }>;
}

let cachedPromise: Promise<ActiveAdsResponse> | null = null;
function fetchActiveAdsOnce(): Promise<ActiveAdsResponse> {
  if (!cachedPromise) {
    cachedPromise = fetch('/api/ads/active')
      .then((r) => (r.ok ? r.json() : { ads: [], placements: [], popupDelaySeconds: 12, announcements: [] }))
      .catch(() => ({ ads: [], placements: [], popupDelaySeconds: 12, announcements: [] }));
    setTimeout(() => {
      cachedPromise = null;
    }, 30_000);
  }
  return cachedPromise;
}

function sendAdBeacon(endpoint: '/api/ads/impression' | '/api/ads/click', campaignId: string) {
  void fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ campaignId }),
  }).catch(() => {});
}

export function AnnouncementStrip() {
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; message: string }>>([]);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    void fetchActiveAdsOnce().then((res) => setAnnouncements(res.announcements || []));
  }, []);

  if (dismissed || announcements.length === 0) return null;
  const top = announcements[0];

  return (
    <div className="bg-gradient-to-r from-[#0B2D6B] via-[#1E3A8A] to-[#0B2D6B] border-b border-[#F4B400]/30 text-white px-4 py-2 text-xs">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <p className="truncate">
          <span className="font-bold text-[#F4B400] mr-2">{top.title}:</span>
          <span className="text-slate-100">{top.message}</span>
        </p>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="text-slate-300 hover:text-white shrink-0 cursor-pointer"
          aria-label="Dismiss announcement"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function AdSlotRenderer({
  placementId,
  className = '',
}: {
  placementId: string;
  className?: string;
}) {
  const [data, setData] = useState<ActiveAdsResponse | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [popupReady, setPopupReady] = useState(placementId !== 'popup_ad');
  const impressionSentRef = useRef<string | null>(null);

  useEffect(() => {
    void fetchActiveAdsOnce().then(setData);
  }, []);

  useEffect(() => {
    if (placementId !== 'popup_ad' || !data) return;
    const capKey = 'advrt_popup_shown';
    if (sessionStorage.getItem(capKey) === '1') return;
    const timer = setTimeout(() => {
      setPopupReady(true);
      sessionStorage.setItem(capKey, '1');
    }, Math.max(4, data.popupDelaySeconds || 12) * 1000);
    return () => clearTimeout(timer);
  }, [placementId, data]);

  const selectedAd = useMemo(() => {
    if (!data || !data.ads) return null;
    const matching = data.ads.filter((a) => a.placementId === placementId);
    if (matching.length === 0) return null;
    const pCfg = data.placements?.find((p) => p.id === placementId);
    if (pCfg?.rotationMode === 'priority') {
      return [...matching].sort((a, b) => b.priority - a.priority)[0];
    }
    if (pCfg?.rotationMode === 'weighted') {
      const pool: ActivePublicAd[] = [];
      for (const ad of matching) {
        const w = Math.max(1, Math.min(5, Math.round(ad.priority / 2)));
        for (let i = 0; i < w; i++) pool.push(ad);
      }
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return matching[Math.floor(Math.random() * matching.length)];
  }, [data, placementId]);

  useEffect(() => {
    if (selectedAd && popupReady && !dismissed && impressionSentRef.current !== selectedAd.id) {
      impressionSentRef.current = selectedAd.id;
      sendAdBeacon('/api/ads/impression', selectedAd.id);
    }
  }, [selectedAd, popupReady, dismissed]);

  if (!selectedAd || dismissed || !popupReady) return null;

  const isFloating = placementId === 'floating_ad';
  const isPopup = placementId === 'popup_ad';

  const mediaElement =
    selectedAd.mediaType === 'video' ? (
      <video
        src={selectedAd.mediaUrl}
        autoPlay={selectedAd.autoplayVideo}
        muted={selectedAd.mutedVideo}
        loop
        playsInline
        controls={!selectedAd.autoplayVideo}
        className="w-full h-full object-cover"
      />
    ) : (
      <img
        src={selectedAd.mediaUrl}
        alt={selectedAd.title}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
      />
    );

  if (isPopup) {
    return (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="max-w-lg w-full glass-surface rounded-2xl overflow-hidden shadow-2xl border border-[#F4B400]/30">
          <div className="px-4 py-2.5 bg-[#040C1E] flex items-center justify-between border-b border-white/10">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F4B400]">
              Sponsored · {selectedAd.advertiserName}
            </span>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
              aria-label="Close sponsored promotion"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <a
            href={selectedAd.targetUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={() => sendAdBeacon('/api/ads/click', selectedAd.id)}
            className="block"
          >
            <div className="aspect-video bg-[#071636] overflow-hidden">{mediaElement}</div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="font-display font-bold text-white text-base">{selectedAd.title}</p>
                {selectedAd.description && (
                  <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{selectedAd.description}</p>
                )}
              </div>
              <span className="btn-gold px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 inline-flex items-center gap-1">
                Visit <ExternalLink className="w-3.5 h-3.5" />
              </span>
            </div>
          </a>
        </div>
      </div>
    );
  }

  if (isFloating) {
    return (
      <div className="fixed bottom-4 right-4 z-40 w-72 max-w-[85vw] glass-surface rounded-2xl overflow-hidden shadow-2xl border border-[#F4B400]/30">
        <div className="px-3 py-1.5 bg-[#040C1E]/95 flex items-center justify-between border-b border-white/10">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F4B400]">
            Sponsored
          </span>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close floating ad"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <a
          href={selectedAd.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={() => sendAdBeacon('/api/ads/click', selectedAd.id)}
          className="block"
        >
          <div className="aspect-[16/9] bg-[#071636] overflow-hidden">{mediaElement}</div>
          <div className="p-2.5 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-white truncate">{selectedAd.title}</p>
            <ExternalLink className="w-3.5 h-3.5 text-[#F4B400] shrink-0" />
          </div>
        </a>
      </div>
    );
  }

  return (
    <div className={`w-full ${className}`}>
      <div className="glass-surface rounded-2xl overflow-hidden border border-white/10">
        <div className="px-3.5 py-1.5 bg-[#040C1E]/70 flex items-center justify-between text-[10px] text-slate-400 border-b border-white/5">
          <span>Sponsored · {selectedAd.advertiserName}</span>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="hover:text-white cursor-pointer"
            aria-label="Hide ad"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
        <a
          href={selectedAd.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={() => sendAdBeacon('/api/ads/click', selectedAd.id)}
          className="flex flex-col sm:flex-row items-stretch group"
        >
          <div className="sm:w-56 md:w-72 aspect-[16/9] sm:aspect-auto sm:h-28 bg-[#071636] overflow-hidden shrink-0">
            {mediaElement}
          </div>
          <div className="p-3.5 flex-1 flex items-center justify-between gap-4 min-w-0">
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-white group-hover:text-[#F4B400] transition-colors truncate">
                {selectedAd.title}
              </p>
              {selectedAd.description && (
                <p className="text-xs text-slate-300 mt-1 line-clamp-2">{selectedAd.description}</p>
              )}
            </div>
            <span className="px-3 py-1.5 rounded-lg bg-[#F4B400]/15 text-[#F4B400] text-xs font-semibold shrink-0 inline-flex items-center gap-1">
              Learn More <ExternalLink className="w-3 h-3" />
            </span>
          </div>
        </a>
      </div>
    </div>
  );
}
