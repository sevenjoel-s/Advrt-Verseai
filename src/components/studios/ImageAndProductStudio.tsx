import React, { useState } from 'react';
import { Download, Image as ImageIcon, Loader2, Share2, Sparkles, Upload } from 'lucide-react';
import {
  ADVERTISING_STYLES,
  IMAGE_ASPECT_RATIOS,
  PRODUCT_CATEGORIES,
  SOCIAL_PLATFORMS,
} from '../../data/catalog.ts';
import { apiFetch, uploadMediaFile } from '../../lib/api.ts';
import { BrandKitDoc, saveProjectDoc } from '../../lib/firestoreRepo.ts';
import { useAuth } from '../../context/AuthContext.tsx';

interface GeneratedImage {
  filename: string;
  url: string;
  mimeType: string;
  bytes: number;
}

export function ImageStudioView({
  brandKits,
  seedPrompt,
}: {
  brandKits: BrandKitDoc[];
  seedPrompt?: string;
}) {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [prompt, setPrompt] = useState(
    seedPrompt || 'Luxury studio product photography on dark slate travertine with golden hour rim lighting'
  );
  const [style, setStyle] = useState(ADVERTISING_STYLES[1]);
  const [lighting, setLighting] = useState('Dramatic warm key light with soft shadows');
  const [composition, setComposition] = useState('Centered hero framing, shallow depth of field');
  const [aspectRatio, setAspectRatio] = useState<string>('1:1');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [variations, setVariations] = useState(1);
  const [selectedKitId, setSelectedKitId] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<GeneratedImage[]>([]);

  const kit = brandKits.find((k) => k.id === selectedKitId);
  const creditEstimate = variations * (imageSize === '4K' ? 8 : imageSize === '2K' ? 6 : 4);

  const handleUploadRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const up = await uploadMediaFile(file);
      setRefUrl(up.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(creditEstimate, 'generate AI advertisement images')) return;
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const fullPrompt = `${prompt}. Style: ${style}. Lighting: ${lighting}. Composition: ${composition}.`;
      const data = await apiFetch<{ images: GeneratedImage[] }>('/api/ai/image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: fullPrompt,
          aspectRatio,
          imageSize,
          variations,
          referenceUploadUrl: refUrl || undefined,
          brandColors: kit
            ? `${kit.primaryColor}, ${kit.secondaryColor}, ${kit.accentColor}`
            : undefined,
        }),
      });
      setResults(data.images);
      await refreshBilling();
      if (data.images[0]) {
        await saveProjectDoc({
          userId: user.uid,
          title: prompt.slice(0, 60),
          type: 'image',
          status: 'completed',
          aspectRatio,
          style,
          thumbnailUrl: data.images[0].url,
          outputUrl: data.images[0].url,
          summary: `${variations}x ${imageSize} AI advertising image`,
          creditCost: creditEstimate,
          isFavorite: false,
          isArchived: false,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">AI Image Studio</h1>
        <p className="text-sm text-slate-400 mt-1">
          Generate commercial product photos, lifestyle advertisements, and multi-aspect campaign creatives.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleGenerate} className="lg:col-span-5 glass-surface rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Creative Prompt</label>
            <textarea
              rows={3}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Advertising Style</label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                {ADVERTISING_STYLES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Brand Kit</label>
              <select
                value={selectedKitId}
                onChange={(e) => setSelectedKitId(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                <option value="">None</option>
                {brandKits.map((k) => (
                  <option key={k.id} value={k.id}>{k.businessName}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Lighting & Mood</label>
            <input
              type="text"
              value={lighting}
              onChange={(e) => setLighting(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Composition</label>
            <input
              type="text"
              value={composition}
              onChange={(e) => setComposition(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Aspect Ratio</label>
            <div className="flex flex-wrap gap-1.5">
              {IMAGE_ASPECT_RATIOS.map((ar) => (
                <button
                  key={ar}
                  type="button"
                  onClick={() => setAspectRatio(ar)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono-num cursor-pointer ${
                    aspectRatio === ar
                      ? 'bg-[#F4B400] text-[#040C1E] font-bold'
                      : 'bg-white/5 text-slate-300 border border-white/10'
                  }`}
                >
                  {ar}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Resolution</label>
              <select
                value={imageSize}
                onChange={(e) => setImageSize(e.target.value as '1K' | '2K' | '4K')}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                <option value="1K">1K Standard</option>
                <option value="2K">2K High-Res (Paid Key)</option>
                <option value="4K">4K Ultra-HD (Paid Key)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Variations</label>
              <select
                value={variations}
                onChange={(e) => setVariations(Number(e.target.value))}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{n} {n === 1 ? 'Image' : 'Variations'}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#F4B400]" />
              {uploading ? 'Uploading...' : refUrl ? 'Change Reference Image' : 'Attach Reference / Product Photo'}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUploadRef} className="hidden" />
            </label>
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between">
            <span className="text-xs font-mono-num text-[#F4B400]">{creditEstimate} credits</span>
            <button
              type="submit"
              disabled={loading}
              className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
              Generate Images
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 glass-surface rounded-2xl p-6 min-h-[360px]">
          {results.length > 0 ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {results.map((img) => (
                <div key={img.filename} className="rounded-xl bg-[#040C1E] border border-white/10 overflow-hidden">
                  <img src={img.url} alt="Generated AI advertisement" className="w-full object-cover max-h-80" />
                  <div className="p-3 flex items-center justify-between text-xs">
                    <span className="font-mono-num text-slate-400">
                      {Math.round(img.bytes / 1024)} KB
                    </span>
                    <a
                      href={`${img.url}?download=1`}
                      download
                      className="btn-gold px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center space-y-2">
              <ImageIcon className="w-9 h-9 text-slate-500" />
              <p className="text-sm font-medium text-slate-300">No images generated in this session yet</p>
              <p className="text-xs text-slate-500 max-w-sm">
                Describe your commercial visual on the left or upload a product image to generate variations.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProductAdStudioView({
  brandKits,
  onLaunchVideoWithPrompt,
}: {
  brandKits: BrandKitDoc[];
  onLaunchVideoWithPrompt: (prompt: string) => void;
}) {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState(PRODUCT_CATEGORIES[0]);
  const [audience, setAudience] = useState('Online retail shoppers');
  const [uploadUrl, setUploadUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<{
    analysis: {
      detectedProduct: string;
      category: string;
      headline: string;
      subheadline: string;
      keyBenefits: string[];
      promotionalCopy: string;
      adImagePrompt: string;
      videoHook: string;
    };
    generatedImage: GeneratedImage | null;
  } | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadMediaFile(file);
      setUploadUrl(up.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(5, 'create a product advertisement')) return;
    if (!user || !uploadUrl) {
      setError('Please upload a product photo first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const kit = brandKits[0];
      const res = await apiFetch<typeof output>('/api/ai/product-analyze', {
        method: 'POST',
        body: JSON.stringify({
          uploadUrl,
          productName,
          targetAudience: audience,
          category,
          generateVisual: true,
          aspectRatio: '4:5',
          brandColors: kit ? `${kit.primaryColor}, ${kit.accentColor}` : undefined,
        }),
      });
      setOutput(res);
      await refreshBilling();
      if (res?.analysis) {
        await saveProjectDoc({
          userId: user.uid,
          title: res.analysis.headline || productName || 'Product Ad',
          type: 'product_ad',
          status: 'completed',
          thumbnailUrl: res.generatedImage?.url || uploadUrl,
          outputUrl: res.generatedImage?.url || uploadUrl,
          summary: res.analysis.subheadline,
          payload: res.analysis as unknown as Record<string, unknown>,
          creditCost: 5,
          isFavorite: false,
          isArchived: false,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Product analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Product Advertisement Studio</h1>
        <p className="text-sm text-slate-400 mt-1">
          Upload a product photo to extract benefits, write ad copy, render a studio backdrop scene, and launch a video commercial.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleAnalyze} className="lg:col-span-5 glass-surface rounded-2xl p-6 space-y-4">
          <label className="block border-2 border-dashed border-white/15 hover:border-[#F4B400]/50 rounded-xl p-6 text-center cursor-pointer transition-colors">
            {uploadUrl ? (
              <img src={uploadUrl} alt="Uploaded product" className="max-h-48 mx-auto rounded-lg object-contain" />
            ) : (
              <div className="space-y-2">
                <Upload className="w-8 h-8 text-[#F4B400] mx-auto" />
                <p className="text-sm font-medium text-white">
                  {uploading ? 'Uploading photo...' : 'Click to upload product photograph'}
                </p>
                <p className="text-xs text-slate-400">PNG, JPG, or WEBP up to 25MB</p>
              </div>
            )}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUpload} className="hidden" />
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Product Name (Optional)</label>
            <input
              type="text"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="Auto-detected if left blank"
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Audience</label>
              <input
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between">
            <span className="text-xs font-mono-num text-[#F4B400]">5 credits (analysis + scene)</span>
            <button
              type="submit"
              disabled={loading || !uploadUrl}
              className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Create Product Ad
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-5">
          {output ? (
            <>
              <div className="grid md:grid-cols-2 gap-5 items-start">
                {output.generatedImage && (
                  <div className="rounded-xl bg-[#040C1E] border border-white/10 overflow-hidden">
                    <img
                      src={output.generatedImage.url}
                      alt={output.analysis.headline}
                      className="w-full object-cover"
                    />
                    <div className="p-3 flex justify-end">
                      <a
                        href={`${output.generatedImage.url}?download=1`}
                        download
                        className="btn-gold px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Ad Image
                      </a>
                    </div>
                  </div>
                )}
                <div className="space-y-3">
                  <p className="text-xs text-[#1E90FF]">{output.analysis.detectedProduct} · {output.analysis.category}</p>
                  <h2 className="font-display text-xl font-bold text-white">{output.analysis.headline}</h2>
                  <p className="text-sm text-slate-300">{output.analysis.subheadline}</p>
                  <ul className="space-y-1.5 text-xs text-slate-300 pt-2">
                    {output.analysis.keyBenefits.map((b) => (
                      <li key={b} className="border-b border-white/5 pb-1.5">• {b}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-slate-400 leading-relaxed pt-1">{output.analysis.promotionalCopy}</p>
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchVideoWithPrompt(
                        `${output.analysis.headline}. ${output.analysis.promotionalCopy} Hook: ${output.analysis.videoHook}`
                      )
                    }
                    className="btn-gold px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer mt-2"
                  >
                    Turn Into 60–180s Commercial Video
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="min-h-[280px] flex flex-col items-center justify-center text-center space-y-2">
              <Sparkles className="w-8 h-8 text-slate-500" />
              <p className="text-sm text-slate-300">Upload a product photograph to generate your campaign pack</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SocialAdsStudioView({ brandKits }: { brandKits: BrandKitDoc[] }) {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [platformId, setPlatformId] = useState(SOCIAL_PLATFORMS[0].id);
  const [businessName, setBusinessName] = useState(brandKits[0]?.businessName || '');
  const [brief, setBrief] = useState('');
  const [tone, setTone] = useState('Bold, direct-response');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    copy: {
      headline: string;
      primaryCaption: string;
      callToAction: string;
      hashtags: string[];
      visualDirection: string;
      recommendedAspectRatio: string;
    };
    image: GeneratedImage | null;
  } | null>(null);

  const selectedPlatform = SOCIAL_PLATFORMS.find((p) => p.id === platformId) ?? SOCIAL_PLATFORMS[0];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(5, 'generate a social media ad')) return;
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const copyRes = await apiFetch<{ result: NonNullable<typeof result>['copy'] }>('/api/ai/marketing', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'social',
          platform: selectedPlatform.name,
          businessName,
          prompt: brief,
          tone,
        }),
      });

      const imgRes = await apiFetch<{ images: GeneratedImage[] }>('/api/ai/image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: `${copyRes.result.visualDirection}. Social media ad visual for ${selectedPlatform.name}, brand: ${businessName}.`,
          aspectRatio: selectedPlatform.aspectRatio,
          imageSize: '1K',
          variations: 1,
        }),
      });

      setResult({ copy: copyRes.result, image: imgRes.images[0] ?? null });
      await refreshBilling();
      await saveProjectDoc({
        userId: user.uid,
        title: `${selectedPlatform.name} · ${copyRes.result.headline}`,
        type: 'social_ad',
        status: 'completed',
        aspectRatio: selectedPlatform.aspectRatio,
        thumbnailUrl: imgRes.images[0]?.url,
        outputUrl: imgRes.images[0]?.url,
        summary: copyRes.result.primaryCaption,
        payload: copyRes.result as unknown as Record<string, unknown>,
        creditCost: 5,
        isFavorite: false,
        isArchived: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Social ad generation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Social Media Ads Studio</h1>
        <p className="text-sm text-slate-400 mt-1">
          Auto-adapt aspect ratios, ad copy, hashtags, and visuals for 9 major social networks.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleGenerate} className="lg:col-span-5 glass-surface rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">Target Platform</label>
            <div className="grid grid-cols-3 gap-2">
              {SOCIAL_PLATFORMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlatformId(p.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium border text-left cursor-pointer ${
                    platformId === p.id
                      ? 'bg-[#F4B400]/15 border-[#F4B400] text-[#F4B400]'
                      : 'bg-[#040C1E] border-white/10 text-slate-300'
                  }`}
                >
                  <div className="truncate">{p.name}</div>
                  <div className="font-mono-num text-[10px] opacity-75">{p.aspectRatio}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Business / Brand Name</label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Offer & Campaign Idea</label>
            <textarea
              rows={3}
              required
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="e.g. 25% off weekend launch for our insulated travel tumbler..."
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Tone</label>
            <input
              type="text"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between">
            <span className="text-xs font-mono-num text-[#F4B400]">5 credits (copy + {selectedPlatform.aspectRatio} visual)</span>
            <button
              type="submit"
              disabled={loading}
              className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
              Generate {selectedPlatform.name} Ad
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 glass-surface rounded-2xl p-6">
          {result ? (
            <div className="grid md:grid-cols-2 gap-5 items-start">
              {result.image && (
                <div className="rounded-xl bg-[#040C1E] border border-white/10 overflow-hidden">
                  <img src={result.image.url} alt={result.copy.headline} className="w-full object-cover" />
                  <div className="p-3 flex justify-between items-center text-xs">
                    <span className="font-mono-num text-slate-400">{selectedPlatform.aspectRatio}</span>
                    <a
                      href={`${result.image.url}?download=1`}
                      download
                      className="btn-gold px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  </div>
                </div>
              )}
              <div className="space-y-3">
                <p className="text-xs text-[#1E90FF]">{selectedPlatform.name} · {selectedPlatform.formats.join(' / ')}</p>
                <h2 className="font-display text-xl font-bold text-white">{result.copy.headline}</h2>
                <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">{result.copy.primaryCaption}</p>
                <p className="text-xs font-semibold text-[#F4B400]">CTA: {result.copy.callToAction}</p>
                <p className="text-xs text-slate-400">{result.copy.hashtags.join(' ')}</p>
                <p className="text-[11px] text-slate-500 pt-2 border-t border-white/10">
                  Note: Export your asset and publish directly inside your authorized {selectedPlatform.name} Ads Manager account.
                </p>
              </div>
            </div>
          ) : (
            <div className="min-h-[280px] flex flex-col items-center justify-center text-center space-y-2">
              <Share2 className="w-8 h-8 text-slate-500" />
              <p className="text-sm text-slate-300">Select a platform and campaign brief to generate ready-to-run ad assets</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
