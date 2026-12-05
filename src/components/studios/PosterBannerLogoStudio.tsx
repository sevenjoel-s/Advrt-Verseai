import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Palette, Redo2, Save, Sparkles, Undo2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { BrandKitDoc, saveBrandKitDoc, saveProjectDoc } from '../../lib/firestoreRepo.ts';
import { useAuth } from '../../context/AuthContext.tsx';

interface CanvasDesignState {
  presetId: string;
  width: number;
  height: number;
  headline: string;
  subheadline: string;
  ctaText: string;
  footerText: string;
  bgColor: string;
  accentColor: string;
  textColor: string;
  fontFamily: string;
  headlineSize: number;
  align: 'left' | 'center';
  bgImageUrl: string;
}

const POSTER_DIMENSIONS = [
  { id: 'poster_3_4', label: 'Print / Digital Poster (900×1200)', width: 900, height: 1200 },
  { id: 'poster_4_5', label: 'Social Poster 4:5 (960×1200)', width: 960, height: 1200 },
  { id: 'poster_1_1', label: 'Square Flyer 1:1 (1080×1080)', width: 1080, height: 1080 },
];

const BANNER_DIMENSIONS = [
  { id: 'banner_web', label: 'Website Hero Banner (1600×900)', width: 1600, height: 900 },
  { id: 'banner_yt', label: 'YouTube Channel Banner (1600×900)', width: 1600, height: 900 },
  { id: 'banner_fb', label: 'Facebook / Storefront Cover (1640×624)', width: 1640, height: 624 },
];

export function PosterBannerStudioView({
  mode,
  brandKits,
  seedPrompt,
}: {
  mode: 'poster' | 'banner';
  brandKits: BrandKitDoc[];
  seedPrompt?: string;
}) {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const dims = mode === 'poster' ? POSTER_DIMENSIONS : BANNER_DIMENSIONS;
  const initialDim = dims[0];

  const [design, setDesign] = useState<CanvasDesignState>({
    presetId: initialDim.id,
    width: initialDim.width,
    height: initialDim.height,
    headline: mode === 'poster' ? 'AUTUMN FLAGSHIP DROP' : 'ELEVATE YOUR EVERYDAY',
    subheadline:
      seedPrompt ||
      (mode === 'poster'
        ? 'Limited edition release · Crafted for performance and enduring style.'
        : 'Commercial-grade innovation delivered worldwide.'),
    ctaText: 'SHOP NOW',
    footerText: brandKits[0]?.website || 'WWW.YOURBRAND.COM',
    bgColor: brandKits[0]?.primaryColor || '#0B2D6B',
    accentColor: brandKits[0]?.accentColor || '#F4B400',
    textColor: '#FFFFFF',
    fontFamily: 'Plus Jakarta Sans',
    headlineSize: mode === 'poster' ? 76 : 68,
    align: 'left',
    bgImageUrl:
      mode === 'poster'
        ? '/src/assets/images/fashion_editorial_ad_1796029275799.jpg'
        : '/src/assets/images/hero_ad_studio_1796029274786.jpg',
  });

  const [history, setHistory] = useState<CanvasDesignState[]>([]);
  const [future, setFuture] = useState<CanvasDesignState[]>([]);
  const [aiBgPrompt, setAiBgPrompt] = useState('');
  const [generatingBg, setGeneratingBg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const updateDesign = (patch: Partial<CanvasDesignState>) => {
    setHistory((h) => [...h.slice(-15), design]);
    setFuture([]);
    setDesign((prev) => ({ ...prev, ...patch }));
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setFuture((f) => [design, ...f]);
    setHistory((h) => h.slice(0, -1));
    setDesign(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setHistory((h) => [...h, design]);
    setFuture((f) => f.slice(1));
    setDesign(next);
  };

  // Render live canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawOverlay = () => {
      const w = design.width;
      const h = design.height;

      // Gradient scrim for guaranteed contrast
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(4, 12, 30, 0.25)');
      grad.addColorStop(0.55, 'rgba(4, 12, 30, 0.52)');
      grad.addColorStop(1, 'rgba(4, 12, 30, 0.92)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Accent top bar
      ctx.fillStyle = design.accentColor;
      ctx.fillRect(0, 0, w, 10);

      const pad = Math.round(w * 0.08);
      const xPos = design.align === 'center' ? w / 2 : pad;
      ctx.textAlign = design.align;

      // Headline wrapping
      ctx.fillStyle = design.textColor;
      ctx.font = `800 ${design.headlineSize}px "${design.fontFamily}", sans-serif`;
      const words = design.headline.split(' ');
      const lines: string[] = [];
      let current = '';
      const maxWidth = w - pad * 2;
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);

      const baseY = mode === 'poster' ? h * 0.58 : h * 0.45;
      lines.forEach((line, i) => {
        ctx.fillText(line, xPos, baseY + i * (design.headlineSize * 1.12));
      });

      // Subheadline
      const subY = baseY + lines.length * (design.headlineSize * 1.12) + 22;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = `400 ${Math.round(design.headlineSize * 0.36)}px "DM Sans", sans-serif`;
      ctx.fillText(design.subheadline.slice(0, 72), xPos, subY);

      // CTA Button
      const ctaY = subY + 42;
      const ctaW = 240;
      const ctaH = 56;
      const ctaX = design.align === 'center' ? w / 2 - ctaW / 2 : pad;
      ctx.fillStyle = design.accentColor;
      ctx.fillRect(ctaX, ctaY, ctaW, ctaH);
      ctx.fillStyle = '#040C1E';
      ctx.textAlign = 'center';
      ctx.font = `700 22px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(design.ctaText, ctaX + ctaW / 2, ctaY + 36);

      // Footer
      ctx.textAlign = design.align;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = `500 20px "JetBrains Mono", monospace`;
      ctx.fillText(design.footerText, xPos, h - 44);
    };

    ctx.fillStyle = design.bgColor;
    ctx.fillRect(0, 0, design.width, design.height);

    if (design.bgImageUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const scale = Math.max(design.width / img.width, design.height / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (design.width - dw) / 2, (design.height - dh) / 2, dw, dh);
        drawOverlay();
      };
      img.onerror = () => drawOverlay();
      img.src = design.bgImageUrl;
    } else {
      drawOverlay();
    }
  }, [design, mode]);

  const handleGenerateBg = async () => {
    if (!aiBgPrompt.trim()) return;
    if (!requireCreditsOrPromptPayment(4, 'generate an AI background')) return;
    setGeneratingBg(true);
    setError(null);
    try {
      const ar =
        mode === 'poster'
          ? design.presetId === 'poster_1_1'
            ? '1:1'
            : '3:4'
          : '16:9';
      const data = await apiFetch<{ images: Array<{ url: string }> }>('/api/ai/image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: `${aiBgPrompt}. Clean commercial advertising background composition with negative space for typography.`,
          aspectRatio: ar,
          imageSize: '1K',
          variations: 1,
          brandColors: `${design.bgColor}, ${design.accentColor}`,
        }),
      });
      if (data.images[0]) {
        updateDesign({ bgImageUrl: data.images[0].url });
      }
      await refreshBilling();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Background generation failed.');
    } finally {
      setGeneratingBg(false);
    }
  };

  const handleDownload = (format: 'png' | 'jpeg') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL(`image/${format}`, 0.94);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `advrt_${mode}_${Date.now()}.${format === 'jpeg' ? 'jpg' : 'png'}`;
    link.click();
  };

  const handleSaveProject = async () => {
    if (!user) return;
    setSaving(true);
    setNotice(null);
    try {
      await saveProjectDoc({
        userId: user.uid,
        title: design.headline || `${mode} Design`,
        type: mode,
        status: 'completed',
        aspectRatio: `${design.width}x${design.height}`,
        thumbnailUrl: design.bgImageUrl,
        summary: design.subheadline,
        payload: design as unknown as Record<string, unknown>,
        isFavorite: false,
        isArchived: false,
      });
      setNotice('Design saved to your Projects library.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {mode === 'poster' ? 'AI Poster Designer' : 'AI Banner Designer'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Edit typography, colors, dimensions, and AI-generated backdrops with instant high-res export.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-35 cursor-pointer"
            title="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-35 cursor-pointer"
            title="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleSaveProject}
            disabled={saving}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Project
          </button>
          <button
            type="button"
            onClick={() => handleDownload('png')}
            className="btn-gold px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PNG
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">{error}</div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-200">{notice}</div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Dimensions</label>
            <select
              value={design.presetId}
              onChange={(e) => {
                const chosen = dims.find((d) => d.id === e.target.value) ?? dims[0];
                updateDesign({ presetId: chosen.id, width: chosen.width, height: chosen.height });
              }}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
            >
              {dims.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Headline</label>
            <input
              type="text"
              value={design.headline}
              onChange={(e) => updateDesign({ headline: e.target.value })}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Subheadline</label>
            <input
              type="text"
              value={design.subheadline}
              onChange={(e) => updateDesign({ subheadline: e.target.value })}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">CTA Button</label>
              <input
                type="text"
                value={design.ctaText}
                onChange={(e) => updateDesign({ ctaText: e.target.value })}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Footer / Website</label>
              <input
                type="text"
                value={design.footerText}
                onChange={(e) => updateDesign({ footerText: e.target.value })}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Accent</label>
              <input
                type="color"
                value={design.accentColor}
                onChange={(e) => updateDesign({ accentColor: e.target.value })}
                className="w-full h-9 rounded-lg bg-transparent cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Headline Size</label>
              <input
                type="number"
                min={32}
                max={120}
                value={design.headlineSize}
                onChange={(e) => updateDesign({ headlineSize: Number(e.target.value) || 64 })}
                className="w-full rounded-lg bg-[#040C1E] border border-white/15 px-2.5 py-2 text-xs font-mono-num text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Alignment</label>
              <select
                value={design.align}
                onChange={(e) => updateDesign({ align: e.target.value as 'left' | 'center' })}
                className="w-full rounded-lg bg-[#040C1E] border border-white/15 px-2 py-2 text-xs text-white"
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              AI Background Replacement (4 credits)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={aiBgPrompt}
                onChange={(e) => setAiBgPrompt(e.target.value)}
                placeholder="e.g. Minimalist navy architectural studio..."
                className="flex-1 rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleGenerateBg}
                disabled={generatingBg}
                className="px-3.5 py-2 rounded-xl bg-[#1E90FF] hover:bg-[#1E90FF]/90 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {generatingBg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Generate
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 glass-surface rounded-2xl p-6 flex flex-col items-center justify-center">
          <canvas
            ref={canvasRef}
            width={design.width}
            height={design.height}
            className="max-w-full max-h-[600px] rounded-xl border border-white/10 shadow-2xl object-contain"
          />
          <div className="mt-4 flex items-center gap-3 text-xs text-slate-400">
            <span className="font-mono-num">{design.width} × {design.height} px</span>
            <button
              type="button"
              onClick={() => handleDownload('jpeg')}
              className="text-[#F4B400] hover:underline cursor-pointer"
            >
              Download JPG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const LOGO_STYLES = [
  'Minimalist',
  'Luxury',
  'Modern Technology',
  'Corporate',
  'Fashion',
  'Creative',
  'Abstract',
  'Icon-based',
  'Wordmark',
  'Combination',
];

export function LogoMakerStudioView({ brandKits }: { brandKits: BrandKitDoc[] }) {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [businessName, setBusinessName] = useState(brandKits[0]?.businessName || 'Apex Horizon');
  const [category, setCategory] = useState('Technology & AI');
  const [description, setDescription] = useState('Precision enterprise logistics and analytics');
  const [style, setStyle] = useState(LOGO_STYLES[0]);
  const [primaryColor, setPrimaryColor] = useState(brandKits[0]?.primaryColor || '#0B2D6B');
  const [accentColor, setAccentColor] = useState(brandKits[0]?.accentColor || '#F4B400');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [concepts, setConcepts] = useState<
    Array<{
      name: string;
      style: string;
      rationale: string;
      symbolIdea: string;
      paletteHexes: string[];
      imageGenerationPrompt: string;
      renderedUrl?: string;
    }>
  >([]);

  const handleGenerateConcepts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(1, 'generate AI logo concepts')) return;
    if (!user) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ result: { concepts: typeof concepts } }>('/api/ai/marketing', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'logo_concepts',
          businessName,
          prompt: `Business: ${businessName}. Category: ${category}. Description: ${description}. Preferred style: ${style}. Colors: ${primaryColor}, ${accentColor}.`,
        }),
      });
      setConcepts(res.result.concepts ?? []);
      await refreshBilling();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo concept generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRenderLogoArtwork = async (idx: number) => {
    const c = concepts[idx];
    if (!c) return;
    if (!requireCreditsOrPromptPayment(4, 'render logo artwork')) return;
    if (!user) return;
    setError(null);
    try {
      const img = await apiFetch<{ images: Array<{ url: string }> }>('/api/ai/image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: `Clean flat vector-style brand logo mark on solid crisp white background, ${c.imageGenerationPrompt}. Minimalist scalable commercial emblem, no busy shadows.`,
          aspectRatio: '1:1',
          imageSize: '1K',
          variations: 1,
        }),
      });
      const url = img.images[0]?.url;
      if (url) {
        setConcepts((prev) => prev.map((item, i) => (i === idx ? { ...item, renderedUrl: url } : item)));
        await saveProjectDoc({
          userId: user.uid,
          title: `${businessName} — ${c.name}`,
          type: 'logo',
          status: 'completed',
          aspectRatio: '1:1',
          style: c.style,
          thumbnailUrl: url,
          outputUrl: url,
          summary: c.rationale,
          isFavorite: false,
          isArchived: false,
        });
      }
      await refreshBilling();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo render failed.');
    }
  };

  const handleDownloadSvgVector = () => {
    const initials = businessName
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="${primaryColor}" />
  <circle cx="256" cy="210" r="108" fill="none" stroke="${accentColor}" stroke-width="18" />
  <text x="256" y="232" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, sans-serif" font-size="88" font-weight="800">${initials}</text>
  <text x="256" y="408" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, sans-serif" font-size="40" font-weight="700">${businessName.replace(/</g, '')}</text>
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${businessName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_logo.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToBrandKit = async (logoUrl?: string) => {
    if (!user) return;
    await saveBrandKitDoc({
      userId: user.uid,
      businessName,
      description,
      primaryColor,
      secondaryColor: '#1E90FF',
      accentColor,
      logoUrl: logoUrl || '',
    });
    setNotice('Saved logo colors and identity to your Brand Kit.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">AI Logo Maker</h1>
          <p className="text-sm text-slate-400 mt-1">
            Generate logo concepts, render studio emblems, export clean vector SVGs, and sync to your Brand Kit.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadSvgVector}
          className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export Monogram SVG
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">{error}</div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-200">{notice}</div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleGenerateConcepts} className="lg:col-span-4 glass-surface rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Business Name</label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Business Category</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Brand Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Logo Style</label>
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
            >
              {LOGO_STYLES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Primary Color</label>
              <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-full h-9 rounded cursor-pointer" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Accent Color</label>
              <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-full h-9 rounded cursor-pointer" />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full btn-gold py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Palette className="w-4 h-4" />}
            Generate 4 Logo Concepts (1 credit)
          </button>

          <p className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-white/10">
            Trademark notice: AI-generated logo concepts should be checked for existing trademark conflicts in your jurisdiction before commercial registration.
          </p>
        </form>

        <div className="lg:col-span-8 grid sm:grid-cols-2 gap-4">
          {concepts.length > 0 ? (
            concepts.map((c, idx) => (
              <div key={c.name} className="glass-surface rounded-2xl p-5 space-y-3">
                {c.renderedUrl ? (
                  <img src={c.renderedUrl} alt={c.name} className="w-full aspect-square object-contain rounded-xl bg-white p-4" />
                ) : (
                  <div
                    className="w-full aspect-video rounded-xl flex items-center justify-center text-center p-4"
                    style={{ background: primaryColor }}
                  >
                    <span className="font-display text-2xl font-extrabold" style={{ color: accentColor }}>
                      {businessName}
                    </span>
                  </div>
                )}
                <div>
                  <p className="text-xs text-[#1E90FF]">{c.style}</p>
                  <h3 className="font-display font-bold text-white">{c.name}</h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{c.rationale}</p>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleRenderLogoArtwork(idx)}
                    className="btn-gold px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Render Artwork (4 credits)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveToBrandKit(c.renderedUrl)}
                    className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
                  >
                    Save to Brand Kit
                  </button>
                  {c.renderedUrl && (
                    <a
                      href={`${c.renderedUrl}?download=1`}
                      download
                      className="px-3 py-2 rounded-lg bg-white/5 text-xs text-slate-200 hover:bg-white/10"
                    >
                      Download
                    </a>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="sm:col-span-2 glass-surface rounded-2xl p-10 text-center space-y-2">
              <Palette className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">Enter your brand details to explore 4 custom logo concepts</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
