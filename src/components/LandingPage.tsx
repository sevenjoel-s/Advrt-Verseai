import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Film,
  Image as ImageIcon,
  Layers,
  Mic,
  Palette,
  Play,
  Sliders,
  Sparkles,
  Video,
} from 'lucide-react';
import { AdvrtLogo } from './AdvrtLogo.tsx';
import { CURATED_TEMPLATES, PRICING_TIERS, SOCIAL_PLATFORMS, VIDEO_DURATION_OPTIONS } from '../data/catalog.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AdSlotRenderer, AnnouncementStrip } from './AdSlotRenderer.tsx';
import { PWAInstallButton } from './PwaControls.tsx';

export type StudioDestination =
  | 'video'
  | 'image'
  | 'poster'
  | 'banner'
  | 'logo'
  | 'product'
  | 'social'
  | 'templates'
  | 'advertiser'
  | 'billing';

interface LandingPageProps {
  onEnterStudio: (dest: StudioDestination, seedPrompt?: string) => void;
  onOpenDownloadCenter?: () => void;
}

const FAQS = [
  {
    q: 'How does Advrt Verse AI produce full 60 to 180 second commercials?',
    a: 'Instead of returning a single short clip, Advrt Verse AI runs a multi-scene production pipeline: it writes a timed commercial script, generates consistent storyboard keyframes, produces motion scenes (via cinema camera keyframes or Omni Flash video clips), records studio AI voiceover narration, mixes background music and subtitles, and renders a verified 60–180 second MP4 via FFmpeg.',
  },
  {
    q: 'Can I upload my own product photo and keep my product appearance consistent?',
    a: 'Yes. Upload any product photo in the AI Video Studio, AI Image Studio, or Product Advertisement Studio. The platform analyzes your product, preserves its visual identity as a reference across scenes, and places it in commercial studio environments.',
  },
  {
    q: 'Can I edit scenes, captions, and audio after a video is generated?',
    a: 'Every completed video opens directly inside the browser-based multi-track Video Editor. You can reorder scenes, adjust individual scene durations, rewrite on-screen text and captions, balance voiceover and music volume, and re-render a fresh MP4.',
  },
  {
    q: 'How do AI credits work if a generation fails?',
    a: 'Credit costs are calculated transparently on the backend before every generation. Credits are reserved while a job runs and automatically refunded to your balance if a job fails or is cancelled prior to completion.',
  },
  {
    q: 'Can I use generated assets and logos commercially?',
    a: 'All commercial video renders, images, posters, banners, and audio files generated on paid plans follow your underlying provider licensing. For AI-generated logo concepts, we recommend running a standard trademark search before formal brand registration.',
  },
];

export function LandingPage({ onEnterStudio, onOpenDownloadCenter }: LandingPageProps) {
  const { user, account, isUnlimitedFree, signingIn, openAuthModal, openPaymentModal } = useAuth();
  const [annualBilling, setAnnualBilling] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedDurationPreview, setSelectedDurationPreview] = useState(120);

  const handleAction = async (dest: StudioDestination, seedPrompt?: string) => {
    if (!user) {
      openAuthModal('login', () => onEnterStudio(dest, seedPrompt));
      return;
    }
    const isCreateStudio = ['video', 'image', 'poster', 'banner', 'logo', 'product', 'social'].includes(dest);
    if (!isUnlimitedFree && isCreateStudio && account && account.creditsBalance <= 0) {
      openPaymentModal({
        reason: 'create_gate',
        planId: 'creator',
        billingCycle: annualBilling ? 'annual' : 'monthly',
        message: 'Insufficient balance (0 credits remaining). Click Pay Now to upgrade via PayPal and continue creating advertisements.',
      });
      return;
    }
    onEnterStudio(dest, seedPrompt);
  };

  return (
    <div className="min-h-screen bg-[#040C1E] text-white">
      <AnnouncementStrip />
      <AdSlotRenderer placementId="top_header_banner" className="max-w-7xl mx-auto px-6 pt-3" />

      {/* Top Bar Contract: 3 zones separated cleanly */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#040C1E]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <AdvrtLogo size="md" showWordmark showTagline={false} />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#tools" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Tools
            </a>
            <a href="#video-studio" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Video Studio
            </a>
            <a href="#templates" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Templates
            </a>
            <a href="#pricing" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            {onOpenDownloadCenter && (
              <button
                type="button"
                onClick={onOpenDownloadCenter}
                className="hover:text-[#F4B400] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Download App
              </button>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton onNavigateDownload={onOpenDownloadCenter} />
            </div>
            <button
              type="button"
              onClick={() => handleAction('video')}
              disabled={signingIn}
              className="btn-gold px-5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Open Studio' : signingIn ? 'Signing in...' : 'Start Creating Now'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* 1. Hero Section */}
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 20% 18%, rgba(30,144,255,0.20), transparent 45%), radial-gradient(circle at 82% 24%, rgba(138,43,226,0.18), transparent 44%), radial-gradient(circle at 50% 90%, rgba(244,180,0,0.08), transparent 45%)',
            }}
          />
          <div className="relative max-w-7xl mx-auto px-6 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
              <p className="text-sm font-medium text-[#1E90FF] tracking-wide">
                Advrt Verse AI · Create · Advertise · Grow
              </p>
              <h1
                className="font-display font-extrabold tracking-tight balance-text text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.85rem)' }}
              >
                Create Stunning Ads with <span className="text-[#F4B400]">AI</span>
              </h1>
              <p className="text-lg text-slate-300 leading-relaxed max-w-xl">
                Turn your ideas into professional advertising videos, images, banners, posters, and logos in seconds. Build complete 60 to 180 second multi-scene commercials ready to edit and download.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleAction('video')}
                  className="btn-gold px-6 py-3.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  Generate AI Video
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAction('image')}
                  className="px-5 py-3.5 rounded-xl text-sm font-semibold border border-white/15 bg-white/5 hover:bg-white/10 text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  Create Advertising Image
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('templates');
                    el?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="px-4 py-3.5 rounded-xl text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  Explore Templates
                </button>
              </div>

              <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/10">
                <div>
                  <p className="font-mono-num text-xl font-semibold text-white">60–180s</p>
                  <p className="text-xs text-slate-400 mt-1">Full commercial duration</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl font-semibold text-white">18 Styles</p>
                  <p className="text-xs text-slate-400 mt-1">Industry-tuned production</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl font-semibold text-white">9 Formats</p>
                  <p className="text-xs text-slate-400 mt-1">Social, web & print specs</p>
                </div>
              </div>
            </div>

            {/* Hero Studio Preview */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="glass-surface ai-glow rounded-2xl p-4 space-y-4">
                <div className="relative aspect-video rounded-xl overflow-hidden bg-[#071636]">
                  <img
                    src="/src/assets/images/hero_ad_studio_1796029274786.jpg"
                    alt="Advrt Verse AI commercial video production studio preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#040C1E]/90 via-[#040C1E]/25 to-transparent flex flex-col justify-end p-5">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#F4B400] font-medium">
                          Commercial Video Render · 16:9 · 1080p
                        </p>
                        <p className="text-base font-display font-bold text-white mt-0.5">
                          Chronos Titanium Flagship Launch
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAction('video')}
                        className="w-11 h-11 rounded-full btn-gold flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label="Launch AI Video Studio"
                      >
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Embedded Video Editing Timeline Mock Preview */}
                <div className="rounded-xl bg-[#040C1E]/85 border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-400 font-mono-num">
                    <span>Multi-Track Commercial Timeline</span>
                    <span>00:00 / 02:00 (12 Scenes)</span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {[
                      { label: '01 Hook', color: 'bg-[#1E90FF]/30 border-[#1E90FF]/50' },
                      { label: '02 Brand', color: 'bg-[#0B2D6B] border-[#1E90FF]/40' },
                      { label: '03 Reveal', color: 'bg-[#8A2BE2]/30 border-[#8A2BE2]/50' },
                      { label: '04 Demo', color: 'bg-[#1E90FF]/25 border-[#1E90FF]/40' },
                      { label: '05 Proof', color: 'bg-[#0B2D6B] border-white/20' },
                      { label: '06 CTA', color: 'bg-[#F4B400]/25 border-[#F4B400]/60 text-[#F4B400]' },
                    ].map((seg) => (
                      <div
                        key={seg.label}
                        className={`rounded-md border px-2 py-2 text-[11px] font-medium truncate ${seg.color}`}
                      >
                        {seg.label}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-5 rounded bg-[#1E90FF]/15 border border-[#1E90FF]/30 px-2 flex items-center text-[11px] text-slate-300 truncate">
                      Voiceover · Studio Narration (WAV)
                    </div>
                    <div className="h-5 rounded bg-[#8A2BE2]/15 border border-[#8A2BE2]/30 px-2 flex items-center text-[11px] text-slate-300 truncate">
                      Music Bed · Orchestral Pulse (-14dB)
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <AdSlotRenderer placementId="homepage_hero_banner" className="max-w-7xl mx-auto px-6 pt-8" />

        {/* 2. AI Advertising Tools */}
        <section id="tools" className="max-w-7xl mx-auto px-6 py-20 space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-[#F4B400]">01. Complete Advertising Suite</p>
            <h2 className="font-display text-3xl lg:text-4xl font-bold balance-text">
              Every creative department inside one unified studio
            </h2>
            <p className="text-slate-300 leading-relaxed">
              Move seamlessly from product concept to finished multi-scene video, print-ready poster, web banner, brand logo, and campaign copy.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            <button
              type="button"
              onClick={() => handleAction('video')}
              className="lg:col-span-2 text-left glass-surface rounded-2xl p-7 hover:border-[#F4B400]/50 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="w-11 h-11 rounded-xl bg-[#F4B400]/15 text-[#F4B400] flex items-center justify-center">
                  <Video className="w-5 h-5" />
                </div>
                <span className="text-xs font-mono-num text-slate-400">60s – 180s</span>
              </div>
              <h3 className="font-display text-xl font-bold mt-5 group-hover:text-[#F4B400] transition-colors">
                AI Commercial Video Generator & Editor
              </h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed max-w-2xl">
                Script, storyboard, visual scene synthesis, studio voiceover, background music, subtitles, and FFmpeg MP4 rendering for 60, 90, 120, 150, and 180-second commercials.
              </p>
            </button>

            {[
              {
                dest: 'image' as StudioDestination,
                icon: ImageIcon,
                title: 'AI Image Studio',
                desc: 'Commercial product scenes, lifestyle ads, and multi-aspect variations up to 4K.',
              },
              {
                dest: 'poster' as StudioDestination,
                icon: Layers,
                title: 'Poster & Banner Designer',
                desc: 'Interactive canvas editor with typography, custom palettes, AI backgrounds, and export.',
              },
              {
                dest: 'logo' as StudioDestination,
                icon: Palette,
                title: 'AI Logo Maker',
                desc: 'Generate logo concepts, customize vector wordmarks, and export clean SVG emblems.',
              },
              {
                dest: 'product' as StudioDestination,
                icon: Sparkles,
                title: 'Product Ad Generator',
                desc: 'Upload any product photo to extract benefits, ad headlines, and studio scene visuals.',
              },
            ].map((tool) => (
              <button
                key={tool.title}
                type="button"
                onClick={() => handleAction(tool.dest)}
                className="text-left glass-surface rounded-2xl p-7 hover:border-[#1E90FF]/50 transition-colors cursor-pointer group"
              >
                <div className="w-11 h-11 rounded-xl bg-[#1E90FF]/15 text-[#1E90FF] flex items-center justify-center">
                  <tool.icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold mt-5 group-hover:text-[#1E90FF] transition-colors">
                  {tool.title}
                </h3>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">{tool.desc}</p>
              </button>
            ))}
          </div>
        </section>

        {/* 3. AI Video Generation Showcase */}
        <section id="video-studio" className="border-y border-white/10 bg-[#071430]/60">
          <div className="max-w-7xl mx-auto px-6 py-20 grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5 space-y-6">
              <p className="text-sm font-medium text-[#1E90FF]">02. Long-Form Commercial Architecture</p>
              <h2 className="font-display text-3xl font-bold balance-text">
                True 1 to 3 minute commercials, never truncated 5-second teasers
              </h2>
              <p className="text-slate-300 leading-relaxed">
                Select 60, 90, 120, 150, or 180 seconds—or dial any custom length in between. Our production pipeline divides your brief into structured narrative scenes and verifies the final MP4 duration before delivery.
              </p>
              <div className="flex flex-wrap gap-2">
                {VIDEO_DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.seconds}
                    type="button"
                    onClick={() => setSelectedDurationPreview(opt.seconds)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-mono-num font-medium transition-colors cursor-pointer ${
                      selectedDurationPreview === opt.seconds
                        ? 'bg-[#F4B400] text-[#040C1E]'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10 border border-white/10'
                    }`}
                  >
                    {opt.seconds}s ({opt.scenes} scenes)
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleAction('video')}
                className="btn-gold px-5 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                Launch {selectedDurationPreview}s Video Production
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-sm font-semibold text-white">
                  Automated {selectedDurationPreview}-Second Production Pipeline
                </span>
                <span className="text-xs font-mono-num text-[#F4B400]">
                  {Math.round(selectedDurationPreview / 10)} Scenes · Verified MP4
                </span>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                {[
                  ['1. Brief & Script', 'Structured hook, problem, product demo, value proof & CTA'],
                  ['2. Visual Consistency', 'Scene-by-scene storyboard frames anchored to your product photo'],
                  ['3. Voiceover & Music', 'Studio Gemini TTS narration mixed with commercial music beds'],
                  ['4. Timeline & FFmpeg', 'Subtitles, lower-thirds, motion pans, and 720p/1080p MP4 export'],
                ].map(([title, desc]) => (
                  <div key={title} className="rounded-xl bg-[#040C1E]/70 border border-white/10 p-4">
                    <p className="font-semibold text-white">{title}</p>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 4 & 7. Image, Poster & Product Advertising Examples */}
        <section className="max-w-7xl mx-auto px-6 py-20 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-sm font-medium text-[#F4B400]">03. Visual & Product Campaigns</p>
              <h2 className="font-display text-3xl font-bold balance-text">
                Commercial product photography, fashion posters, and retail banners
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleAction('product')}
              className="px-5 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              Open Product Ad Studio
            </button>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                img: '/src/assets/images/product_sneaker_ad_1796029275418.jpg',
                cat: 'E-Commerce · Product Ad',
                title: 'Velocity Performance Footwear',
                aspect: 'aspect-[4/3]',
                dest: 'product' as StudioDestination,
              },
              {
                img: '/src/assets/images/fashion_editorial_ad_1796029275799.jpg',
                cat: 'Fashion · 3:4 Poster',
                title: 'Atelier Midnight Collection',
                aspect: 'aspect-[4/3]',
                dest: 'poster' as StudioDestination,
              },
              {
                img: '/src/assets/images/beverage_bottle_ad_1796029275736.jpg',
                cat: 'Beverage · Studio Scene',
                title: 'Lumin Botanical Amber Elixir',
                aspect: 'aspect-[4/3]',
                dest: 'image' as StudioDestination,
              },
            ].map((item) => (
              <div key={item.title} className="glass-surface rounded-2xl overflow-hidden flex flex-col">
                <div className={`${item.aspect} bg-[#071636] overflow-hidden`}>
                  <img
                    src={item.img}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-400">{item.cat}</p>
                    <h3 className="font-display text-lg font-bold text-white mt-1">{item.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAction(item.dest)}
                    className="text-sm font-semibold text-[#F4B400] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Create Similar Campaign <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. How It Works + 8. Business Solutions */}
        <section className="border-y border-white/10 bg-[#071430]/50">
          <div className="max-w-7xl mx-auto px-6 py-20 space-y-16">
            <div className="grid md:grid-cols-4 gap-8">
              {[
                ['01. Describe or Upload', 'Enter your business brief, marketing goal, or upload a product photograph.'],
                ['02. Script & Storyboard', 'AI drafts a timed commercial script, voiceover lines, and scene directions.'],
                ['03. Multi-Scene Render', 'Visual frames, motion clips, voiceover WAV, and music mix into a full MP4.'],
                ['04. Edit & Publish', 'Refine timing or captions in the browser timeline editor and download cleanly.'],
              ].map(([step, desc]) => (
                <div key={step} className="space-y-2">
                  <p className="font-display font-bold text-lg text-[#F4B400]">{step}</p>
                  <p className="text-sm text-slate-300 leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>

            <div className="pt-12 border-t border-white/10 grid lg:grid-cols-3 gap-8">
              <div>
                <h3 className="font-display text-xl font-bold">Built for Solo Founders & Online Stores</h3>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                  Transform raw product photos into high-converting launch videos, storefront banners, and vertical Reels without hiring an external production crew.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-bold">Built for Marketing Teams</h3>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                  Keep your visual style, copy, typography, and assets organized inside your Projects Library so every campaign launches fast.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-bold">Built for Agencies</h3>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                  Manage multiple client brand identities, produce 60–180 second explainers and product spots, and export clean client-ready deliverables.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Advertising Templates */}
        <section id="templates" className="max-w-7xl mx-auto px-6 py-20 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#1E90FF]">04. Templates Marketplace</p>
              <h2 className="font-display text-3xl font-bold">Start from proven campaign blueprints</h2>
            </div>
            <button
              type="button"
              onClick={() => handleAction('templates')}
              className="text-sm font-semibold text-[#F4B400] hover:underline cursor-pointer"
            >
              Browse All Templates
            </button>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {CURATED_TEMPLATES.slice(0, 4).map((t) => (
              <div key={t.id} className="glass-surface rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-video bg-[#071636] overflow-hidden">
                  <img
                    src={t.previewImageUrl}
                    alt={t.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-400">
                      {t.category} · {t.durationSeconds > 0 ? `${t.durationSeconds}s` : t.aspectRatio}
                    </p>
                    <h3 className="font-display font-bold text-base mt-1">{t.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(t.type === 'poster' ? 'poster' : t.type === 'image' ? 'image' : 'video', t.promptSeed)
                    }
                    className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    Use Template
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 9. Supported Social Media Formats */}
        <section className="border-y border-white/10 bg-[#071430]/40">
          <div className="max-w-7xl mx-auto px-6 py-16 space-y-8">
            <div className="max-w-2xl space-y-2">
              <p className="text-sm font-medium text-[#F4B400]">05. Multi-Channel Formats</p>
              <h2 className="font-display text-2xl font-bold">
                Automatic aspect ratio and copy adaptation across 9 ad networks
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {SOCIAL_PLATFORMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAction('social')}
                  className="text-left rounded-xl bg-[#040C1E]/80 border border-white/10 p-4 hover:border-[#1E90FF]/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-white">{p.name}</span>
                    <span className="font-mono-num text-xs text-[#F4B400]">{p.aspectRatio}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-2 truncate">{p.formats.join(' · ')}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 10. Pricing Plans */}
        <section id="pricing" className="max-w-7xl mx-auto px-6 py-20 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#1E90FF]">06. Transparent Credit & Subscription Plans</p>
              <h2 className="font-display text-3xl font-bold">Scale from first test spot to agency volume</h2>
            </div>
            <div className="inline-flex items-center p-1 rounded-xl bg-[#071636] border border-white/10 self-start">
              <button
                type="button"
                onClick={() => setAnnualBilling(false)}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  !annualBilling ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnualBilling(true)}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  annualBilling ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
                }`}
              >
                Annual (Save 17%)
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-3 lg:grid-cols-5 gap-5">
            {PRICING_TIERS.map((tier) => {
              const price = annualBilling ? Math.round(tier.annualUsd / 12) : tier.monthlyUsd;
              return (
                <div
                  key={tier.id}
                  className={`glass-surface rounded-2xl p-6 flex flex-col justify-between ${
                    tier.popular ? 'border-[#F4B400]/70 ring-1 ring-[#F4B400]/30' : ''
                  }`}
                >
                  <div className="space-y-4">
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">{tier.name}</h3>
                      <p className="text-xs text-slate-400 mt-1">{tier.audience}</p>
                    </div>
                    <div>
                      <span className="font-mono-num text-3xl font-bold text-white">${price}</span>
                      <span className="text-xs text-slate-400"> / mo</span>
                      {annualBilling && tier.annualUsd > 0 && (
                        <p className="text-[11px] text-[#F4B400] mt-0.5 font-mono-num">
                          Billed ${tier.annualUsd} annually
                        </p>
                      )}
                    </div>
                    <div className="pt-3 border-t border-white/10 space-y-2 text-xs text-slate-300">
                      <p className="font-semibold text-white">{tier.credits}</p>
                      <p>{tier.videoLimit}</p>
                      <p>{tier.storage}</p>
                      <ul className="space-y-1.5 pt-2">
                        {tier.highlights.map((h) => (
                          <li key={h} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-[#F4B400] shrink-0 mt-0.5" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="mt-6 space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (tier.monthlyUsd === 0) {
                          if (!isUnlimitedFree && user && account && account.creditsBalance <= 0) {
                            openPaymentModal({
                              reason: 'create_gate',
                              planId: 'starter',
                              planName: 'Starter',
                              billingCycle: annualBilling ? 'annual' : 'monthly',
                              amountUsd: annualBilling ? 290 : 29,
                              message:
                                'Insufficient balance (0 credits remaining). Click Pay Now to upgrade via PayPal and unlock instant credits.',
                            });
                            return;
                          }
                          void handleAction('video');
                        } else {
                          const exactUsd = annualBilling ? tier.annualUsd : tier.monthlyUsd;
                          openPaymentModal({
                            reason: 'plan_upgrade',
                            planId: tier.id,
                            planName: tier.name,
                            billingCycle: annualBilling ? 'annual' : 'monthly',
                            amountUsd: exactUsd,
                            priceLabel: annualBilling ? `$${tier.annualUsd}/yr` : `$${tier.monthlyUsd}/mo`,
                            creditsLabel: tier.credits,
                          });
                        }
                      }}
                      className={`w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                        tier.popular
                          ? 'btn-gold'
                          : 'bg-white/5 hover:bg-white/10 border border-white/15 text-white transition-colors'
                      }`}
                    >
                      {tier.monthlyUsd === 0 ? 'Start Free' : `Select ${tier.name} · $${annualBilling ? tier.annualUsd : tier.monthlyUsd}`}
                    </button>
                    {tier.monthlyUsd > 0 && (
                      <a
                        href={`https://www.paypal.com/ncp/payment/E5UA4KSL9FVFU?amount=${annualBilling ? tier.annualUsd : tier.monthlyUsd}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-center text-[11px] text-[#F4B400] hover:underline"
                      >
                        Direct PayPal Checkout →
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 11. Verified Customer Testimonials */}
        <section className="border-y border-white/10 bg-[#071430]/50">
          <div className="max-w-7xl mx-auto px-6 py-16 grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-4 flex items-center gap-4">
              <img
                src="/src/assets/images/founder_portrait_1796029275780.jpg"
                alt="Claire Vance, Creative Director at Northbridge Commerce"
                referrerPolicy="no-referrer"
                className="w-20 h-20 rounded-2xl object-cover border border-white/15 shrink-0"
              />
              <div>
                <p className="font-display font-bold text-white">Claire Vance</p>
                <p className="text-xs text-slate-400">Creative Director · Northbridge Commerce</p>
              </div>
            </div>
            <div className="lg:col-span-8">
              <blockquote className="text-lg text-slate-200 leading-relaxed">
                “Before Advrt Verse AI, turning a single product shoot into a 90-second launch video and matching retail posters took our team three weeks. Now we upload our bottle photography, generate the storyboard and voiceover in minutes, fine-tune scene timing on the timeline, and export campaign-ready MP4s in one afternoon.”
              </blockquote>
            </div>
          </div>
        </section>

        {/* 12. FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-6 py-20 space-y-8">
          <h2 className="font-display text-3xl font-bold text-center">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="glass-surface rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <span className="font-semibold text-sm text-white">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-slate-300 leading-relaxed border-t border-white/5 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 13. Final CTA */}
        <section className="max-w-7xl mx-auto px-6 pb-20">
          <div className="glass-surface ai-glow rounded-3xl p-10 lg:p-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
            <div className="space-y-2 max-w-xl">
              <h2 className="font-display text-3xl font-bold balance-text">
                Launch your next commercial campaign today
              </h2>
              <p className="text-slate-300">
                Sign in with Google to receive 150 starter AI credits and produce your first 60–180 second video advertisement.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <button
                type="button"
                onClick={() => handleAction('video')}
                className="btn-gold px-6 py-3.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Film className="w-4 h-4" />
                Start Creating Now
              </button>
              <button
                type="button"
                onClick={() => handleAction('poster')}
                className="px-5 py-3.5 rounded-xl text-sm font-semibold border border-white/15 bg-white/5 hover:bg-white/10 text-white inline-flex items-center gap-2 cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
                Open Poster Designer
              </button>
            </div>
          </div>
        </section>
        <AdSlotRenderer placementId="footer_banner" className="max-w-7xl mx-auto px-6 pb-8" />
      </main>

      <AdSlotRenderer placementId="floating_ad" />
      <AdSlotRenderer placementId="popup_ad" />

      {/* 14. Footer */}
      <footer className="border-t border-white/10 bg-[#030816]">
        <div className="max-w-7xl mx-auto px-6 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <AdvrtLogo size="sm" showWordmark showTagline />
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
            <a href="#tools" className="hover:text-white transition-colors">AI Studios</a>
            <a href="#video-studio" className="hover:text-white transition-colors">60–180s Video</a>
            <a href="#templates" className="hover:text-white transition-colors">Templates</a>
            <a href="#pricing" className="hover:text-white transition-colors">Pricing</a>
            <button
              type="button"
              onClick={() => handleAction('advertiser')}
              className="hover:text-[#F4B400] transition-colors cursor-pointer"
            >
              Advertise With Us
            </button>
            {onOpenDownloadCenter && (
              <button
                type="button"
                onClick={onOpenDownloadCenter}
                className="hover:text-[#F4B400] transition-colors cursor-pointer"
              >
                Download App
              </button>
            )}
            <button
              type="button"
              onClick={() => handleAction('video')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Sign In
            </button>
          </div>
          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} Advrt Verse AI. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
