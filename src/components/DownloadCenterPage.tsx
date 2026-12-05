import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { AdvrtLogo } from './AdvrtLogo.tsx';
import { PWAInstallButton, detectClientOs } from './PwaControls.tsx';

interface ReleaseItem {
  id: string;
  platform: 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'chromebook' | 'web';
  packageType: string;
  version: string;
  channel: string;
  releaseDate: string;
  minOsVersion: string;
  fileSizeLabel: string;
  sha256: string;
  downloadUrl: string;
  storeUrl?: string;
  instructions: string;
  releaseNotes: string;
  isLatest: boolean;
  isRecommended: boolean;
  downloadsCount: number;
}

const PLATFORM_CARDS: Array<{
  id: ReleaseItem['platform'];
  name: string;
  subtitle: string;
  expectedPackages: string;
}> = [
  { id: 'android', name: 'Android', subtitle: 'Phones & Tablets', expectedPackages: 'APK / Google Play' },
  { id: 'ios', name: 'iPhone & iPad (iOS)', subtitle: 'iOS Safari & App Store', expectedPackages: 'App Store / Safari Home Screen' },
  { id: 'windows', name: 'Windows PC', subtitle: 'Windows 10 & 11 (x64)', expectedPackages: 'EXE / MSIX' },
  { id: 'macos', name: 'macOS', subtitle: 'Apple Silicon & Intel', expectedPackages: 'DMG / PKG' },
  { id: 'linux', name: 'Linux Desktop', subtitle: 'Ubuntu, Fedora & Debian', expectedPackages: 'AppImage / DEB / RPM' },
  { id: 'chromebook', name: 'Chromebook & Web App', subtitle: 'ChromeOS & Modern Browsers', expectedPackages: 'Installable PWA' },
];

export function DownloadCenterPage({ onBackHome }: { onBackHome: () => void }) {
  const client = detectClientOs();
  const [releases, setReleases] = useState<ReleaseItem[]>([]);
  const [counters, setCounters] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    void fetch('/api/downloads/releases')
      .then((r) => (r.ok ? r.json() : { releases: [], downloadCounters: {} }))
      .then((d) => {
        setReleases(d.releases || []);
        setCounters(d.downloadCounters || {});
      })
      .finally(() => setLoading(false));
  }, []);

  const getReleasesForPlatform = (plat: ReleaseItem['platform']) =>
    releases.filter((r) => r.platform === plat);

  return (
    <div className="min-h-screen bg-[#040C1E] text-white">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#040C1E]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-3 text-left cursor-pointer"
          >
            <AdvrtLogo size="sm" showWordmark showTagline={false} />
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-[#F4B400]" />
              QR Code
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Studio
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Smart OS Detection Banner */}
        <section className="warm-surface rounded-3xl p-7 lg:p-10 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F4B400]">
              <Smartphone className="w-4 h-4" />
              Detected Device: {client.label}
            </div>
            <h1 className="font-display text-3xl lg:text-4xl font-bold text-white balance-text">
              Download Advrt Verse AI on every device
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
              Install our offline-ready Progressive Web App directly in one click or download verified native packages managed from our release pipeline. All binaries include SHA-256 verification checksums.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <PWAInstallButton
                label="Install Web App (PWA)"
                className="btn-gold px-5 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-[#1E90FF]" />
                Scan on Mobile
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl bg-[#040C1E]/85 border border-white/10 p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              Verified Installation Standards
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#F4B400] shrink-0 mt-0.5" />
                <span>HTTPS + Service Worker offline studio shell across Chrome, Edge, Safari, and Android.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#F4B400] shrink-0 mt-0.5" />
                <span>{client.isIos ? 'iOS devices install natively via Safari Add to Home Screen or Apple App Store (APK hidden).' : 'SHA-256 verified installers only appear once uploaded by release engineers.'}</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#F4B400] shrink-0 mt-0.5" />
                <span>Total verified app installs tracked: {Object.values(counters).reduce((s, n) => s + n, 0)}</span>
              </li>
            </ul>
          </div>
        </section>

        {/* Platform Matrix */}
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold text-white">Supported Platforms & Packages</h2>
            {loading && <span className="text-xs text-slate-400">Checking verified builds...</span>}
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {PLATFORM_CARDS.map((plat) => {
              const items = getReleasesForPlatform(plat.id);
              const isDetected = client.os === plat.id;
              return (
                <div
                  key={plat.id}
                  className={`glass-surface rounded-2xl p-6 flex flex-col justify-between gap-5 ${
                    isDetected ? 'border-[#F4B400]/70 ring-1 ring-[#F4B400]/30' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-400">{plat.subtitle}</p>
                        <h3 className="font-display text-lg font-bold text-white mt-0.5">{plat.name}</h3>
                      </div>
                      {isDetected && (
                        <span className="px-2 py-0.5 rounded bg-[#F4B400]/20 text-[#F4B400] text-[10px] font-bold">
                          Your Device
                        </span>
                      )}
                    </div>

                    {items.length > 0 ? (
                      <div className="space-y-3">
                        {items.map((rel) => (
                          <div key={rel.id} className="rounded-xl bg-[#040C1E]/85 border border-white/10 p-3.5 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-white uppercase">
                                {rel.packageType.replace('_', ' ')} · v{rel.version}
                              </span>
                              <span className="text-slate-400 font-mono-num">{rel.fileSizeLabel}</span>
                            </div>
                            <p className="text-[11px] text-slate-400">
                              {rel.channel} · {rel.releaseDate} · Min OS: {rel.minOsVersion}
                            </p>
                            {rel.sha256 && (
                              <p className="text-[10px] font-mono-num text-slate-500 break-all">
                                SHA-256: {rel.sha256}
                              </p>
                            )}
                            {rel.storeUrl ? (
                              <a
                                href={rel.storeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-gold w-full py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5"
                              >
                                Open Official Store <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <a
                                href={rel.downloadUrl}
                                className="btn-gold w-full py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Download {rel.packageType.toUpperCase()}
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : plat.id === 'chromebook' ? (
                      <div className="rounded-xl bg-[#040C1E]/75 border border-white/10 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-xs text-emerald-400 font-semibold">
                          <Globe className="w-4 h-4" /> Ready Now — Live PWA Build
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Runs directly as an installable desktop & Chromebook application with offline shell caching and automatic updates.
                        </p>
                        <PWAInstallButton
                          label="Install PWA Now"
                          className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        />
                      </div>
                    ) : plat.id === 'ios' ? (
                      <div className="rounded-xl bg-[#040C1E]/75 border border-white/10 p-4 space-y-3">
                        <p className="text-xs text-slate-300 leading-relaxed">
                          App Store native listing: <strong className="text-[#F4B400]">Coming Soon</strong>. Use Safari <strong>Share → Add to Home Screen</strong> right now for full-screen mobile studio access.
                        </p>
                        <PWAInstallButton
                          label="Install on iPhone / iPad"
                          className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        />
                      </div>
                    ) : (
                      <div className="rounded-xl bg-[#040C1E]/75 border border-white/10 p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs text-[#F4B400] font-semibold">
                          <Clock className="w-4 h-4" /> Native {plat.expectedPackages} Coming Soon
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Our desktop/mobile installer for {plat.name} will appear here once uploaded and signed. Meanwhile, install the instant Web App (PWA).
                        </p>
                        <PWAInstallButton
                          label={`Install Web App on ${plat.name}`}
                          className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Laptop className="w-3.5 h-3.5" /> {plat.expectedPackages}
                    </span>
                    <span className="font-mono-num">{counters[plat.id] || 0} installs</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {qrOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-sm w-full glass-surface rounded-2xl p-6 space-y-4 text-center">
            <h3 className="font-display text-lg font-bold text-white">Scan to Open Download Center</h3>
            <p className="text-xs text-slate-400">Point your phone or tablet camera to open Advrt Verse AI.</p>
            <div className="bg-white rounded-2xl p-3 inline-block mx-auto">
              <img
                src="/api/downloads/qr?path=/download&format=png"
                alt="QR code for Advrt Verse AI Download Center"
                className="w-52 h-52"
              />
            </div>
            <div className="flex gap-2 justify-center">
              <a
                href="/api/downloads/qr?path=/download&format=png&download=1"
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> PNG
              </a>
              <a
                href="/api/downloads/qr?path=/download&format=svg&download=1"
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> SVG
              </a>
            </div>
            <button
              type="button"
              onClick={() => setQrOpen(false)}
              className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
