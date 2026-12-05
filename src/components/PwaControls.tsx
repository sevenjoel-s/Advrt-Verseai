import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function detectClientOs(): {
  os: 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'chromebook';
  label: string;
  isIos: boolean;
  isMobile: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { os: 'windows', label: 'Desktop Web', isIos: false, isMobile: false };
  }
  const ua = navigator.userAgent || '';
  const platform = (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
  const isIpadTouch = navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);

  if (/iPhone|iPad|iPod/i.test(ua) || isIpadTouch) {
    return { os: 'ios', label: 'iPhone / iPad (iOS)', isIos: true, isMobile: true };
  }
  if (/Android/i.test(ua)) {
    return { os: 'android', label: 'Android', isIos: false, isMobile: true };
  }
  if (/CrOS/i.test(ua)) {
    return { os: 'chromebook', label: 'Chromebook (ChromeOS)', isIos: false, isMobile: false };
  }
  if (/Win/i.test(platform) || /Windows/i.test(ua)) {
    return { os: 'windows', label: 'Windows PC', isIos: false, isMobile: false };
  }
  if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) {
    return { os: 'macos', label: 'macOS', isIos: false, isMobile: false };
  }
  return { os: 'linux', label: 'Linux', isIos: false, isMobile: false };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
    setIsInstalled(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      const client = detectClientOs();
      void fetch('/api/downloads/track-pwa-install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: client.os === 'ios' || client.os === 'android' ? client.os : 'web' }),
      }).catch(() => {});
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setDeferredPrompt(null);
    }
    return res.outcome;
  };

  return {
    canPrompt: Boolean(deferredPrompt),
    isInstalled,
    promptInstall,
  };
}

export function PWAInstallButton({
  className = '',
  label = 'Install App',
  onNavigateDownload,
}: {
  className?: string;
  label?: string;
  onNavigateDownload?: () => void;
}) {
  const { canPrompt, isInstalled, promptInstall } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);
  const client = detectClientOs();

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5" />
        App Installed
      </span>
    );
  }

  const handleClick = async () => {
    if (canPrompt) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') return;
    }
    if (onNavigateDownload && !client.isIos) {
      onNavigateDownload();
      return;
    }
    setShowInstructions(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          className ||
          'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="w-3.5 h-3.5 text-[#F4B400]" />
        {label}
      </button>

      {showInstructions && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full glass-surface rounded-2xl p-6 space-y-4 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#F4B400]" />
                <h3 className="font-display font-bold text-lg">Install Advrt Verse AI</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {client.isIos ? (
              <ol className="space-y-2 text-sm text-slate-300 list-decimal pl-5">
                <li>Open this site in <strong>Safari</strong> on your iPhone or iPad.</li>
                <li className="flex items-center gap-1.5 flex-wrap">
                  Tap the <strong>Share</strong> icon <Share className="w-4 h-4 text-[#1E90FF] inline" /> at the bottom or top toolbar.
                </li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>, then confirm <strong>Add</strong>.</li>
              </ol>
            ) : (
              <div className="space-y-3 text-sm text-slate-300">
                <p>
                  To install Advrt Verse AI as a standalone app on <strong>{client.label}</strong>:
                </p>
                <ol className="space-y-1.5 list-decimal pl-5">
                  <li>Open this page in Chrome, Edge, or Brave.</li>
                  <li>Click the <strong>Install App</strong> icon in the address bar (or open Browser Menu → <em>Install Advrt Verse AI</em>).</li>
                </ol>
              </div>
            )}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="btn-gold px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 text-[#040C1E] text-xs font-bold shadow-2xl">
      <WifiOff className="w-4 h-4" />
      <span>Offline Mode — Cached studio interface active</span>
    </div>
  );
}
