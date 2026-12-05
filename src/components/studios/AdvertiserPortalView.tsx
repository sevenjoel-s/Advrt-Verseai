import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Plus,
  Upload,
} from 'lucide-react';
import { apiFetch, uploadMediaFile } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';

interface PlacementItem {
  id: string;
  surface: 'website' | 'mobile';
  name: string;
  description: string;
  dailyUsd: number;
  weeklyUsd: number;
  monthlyUsd: number;
  cpmUsd: number;
  recommendedSize: string;
  active: boolean;
}

interface CampaignItem {
  id: string;
  advertiserName: string;
  title: string;
  description: string;
  placementId: string;
  mediaUrl: string;
  mediaType: 'image' | 'gif' | 'video';
  targetUrl: string;
  pricingModel: 'daily' | 'weekly' | 'monthly' | 'cpm';
  durationUnitCount: number;
  currency: 'USD' | 'ETB';
  totalAmountUsd: number;
  paymentProvider: string;
  paymentReference?: string;
  paymentStatus: string;
  status: string;
  startDate: string;
  endDate: string;
  impressions: number;
  uniqueImpressions: number;
  clicks: number;
  cpmBudgetUsd: number;
  cpmSpentUsd: number;
  createdAt: string;
}

export function PayPalCheckoutButton() {
  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-xl bg-white p-3.5 text-slate-900 shadow-lg">
      <form
        action="https://www.paypal.com/ncp/payment/E5UA4KSL9FVFU"
        method="post"
        target="_blank"
        className="flex flex-col items-center gap-2"
      >
        <input
          type="submit"
          value="Buy Now"
          className="cursor-pointer font-bold border-0 rounded px-6 h-10 min-w-[11.625rem] text-sm"
          style={{ backgroundColor: '#FFD140', color: '#000000' }}
        />
        <img
          src="https://www.paypalobjects.com/images/Debit_Credit.svg"
          alt="Debit or Credit Card accepted via PayPal"
          className="h-6"
        />
        <div className="text-[11px] text-slate-600 flex items-center gap-1">
          <span>Powered by</span>
          <img
            src="https://www.paypalobjects.com/paypal-ui/logos/svg/paypal-wordmark-color.svg"
            alt="PayPal"
            className="h-3.5"
          />
        </div>
      </form>
    </div>
  );
}

export function AdvertiserPortalView() {
  const { user, etbExchangeRate } = useAuth();
  const [placements, setPlacements] = useState<PlacementItem[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [companyName, setCompanyName] = useState('');
  const [website, setWebsite] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  // New Ad Booking State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [placementId, setPlacementId] = useState('homepage_hero_banner');
  const [pricingModel, setPricingModel] = useState<'daily' | 'weekly' | 'monthly' | 'cpm'>('weekly');
  const [durationUnitCount, setDurationUnitCount] = useState(1);
  const [currency, setCurrency] = useState<'USD' | 'ETB'>('USD');
  const [couponCode, setCouponCode] = useState('');
  const [targetUrl, setTargetUrl] = useState('https://');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'gif' | 'video'>('image');
  const [paymentProvider, setPaymentProvider] = useState<'paypal' | 'stripe' | 'telebirr' | 'cbe_birr' | 'bank_transfer'>('paypal');

  const [priceCalc, setPriceCalc] = useState<{
    baseAmountUsd: number;
    discountUsd: number;
    taxUsd: number;
    totalAmountUsd: number;
    totalAmountEtb: number;
  } | null>(null);

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refInputs, setRefInputs] = useState<Record<string, string>>({});

  const loadData = async () => {
    try {
      const [plRes, meRes] = await Promise.all([
        fetch('/api/ads/placements').then((r) => r.json()),
        apiFetch<{ profile: { companyName?: string; website?: string; contactPhone?: string } | null; campaigns: CampaignItem[] }>(
          '/api/ads/advertiser/me'
        ),
      ]);
      setPlacements(plRes.placements || []);
      setCampaigns(meRes.campaigns || []);
      if (meRes.profile) {
        setCompanyName(meRes.profile.companyName || '');
        setWebsite(meRes.profile.website || '');
        setContactPhone(meRes.profile.contactPhone || '');
      }
    } catch (e) {
      console.error('Failed to load advertiser data:', e);
    }
  };

  useEffect(() => {
    if (user) void loadData();
  }, [user]);

  useEffect(() => {
    void fetch('/api/ads/calculate-price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ placementId, pricingModel, durationUnitCount, couponCode }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setPriceCalc(d);
      })
      .catch(() => {});
  }, [placementId, pricingModel, durationUnitCount, couponCode]);

  const selectedPlacement = useMemo(
    () => placements.find((p) => p.id === placementId),
    [placements, placementId]
  );

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr(null);
    try {
      const res = await uploadMediaFile(file);
      setMediaUrl(res.url);
      if (res.mimeType.startsWith('video/')) setMediaType('video');
      else if (res.mimeType === 'image/gif') setMediaType('gif');
      else setMediaType('image');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Media upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMsg(null);
    setErr(null);
    try {
      if (companyName.trim()) {
        await apiFetch('/api/ads/advertiser/profile', {
          method: 'POST',
          body: JSON.stringify({ companyName, website, contactPhone }),
        });
      }
      const res = await apiFetch<{ campaign: CampaignItem }>('/api/ads/advertiser/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          advertiserName: companyName || user?.displayName || 'Advertiser',
          title,
          description,
          placementId,
          pricingModel,
          durationUnitCount,
          currency,
          couponCode,
          targetUrl,
          mediaUrl,
          mediaType,
          paymentProvider,
        }),
      });
      setTitle('');
      setDescription('');
      setMediaUrl('');
      setMsg(`Campaign "${res.campaign.title}" created (${res.campaign.id}). Complete payment below and submit your transaction reference for admin verification.`);
      await loadData();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to submit campaign.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPaymentRef = async (campaignId: string) => {
    const ref = refInputs[campaignId]?.trim();
    if (!ref) return;
    setErr(null);
    try {
      await apiFetch(`/api/ads/advertiser/campaigns/${campaignId}/payment-ref`, {
        method: 'POST',
        body: JSON.stringify({ paymentReference: ref }),
      });
      setMsg('Payment reference submitted! Status moved to Pending Approval for verification.');
      await loadData();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to submit payment reference.');
    }
  };

  const handleTogglePause = async (campaignId: string) => {
    await apiFetch(`/api/ads/advertiser/campaigns/${campaignId}/pause`, { method: 'POST' });
    await loadData();
  };

  const downloadReceiptPdf = (c: CampaignItem) => {
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text('Advrt Verse AI — Advertising Campaign Receipt', 18, 22);
    doc.setFontSize(11);
    doc.text(`Campaign ID: ${c.id}`, 18, 36);
    doc.text(`Advertiser: ${c.advertiserName}`, 18, 44);
    doc.text(`Campaign Title: ${c.title}`, 18, 52);
    doc.text(`Placement: ${c.placementId}`, 18, 60);
    doc.text(`Pricing Model: ${c.pricingModel.toUpperCase()} (${c.durationUnitCount} units)`, 18, 68);
    doc.text(`Amount USD: $${c.totalAmountUsd.toFixed(2)}`, 18, 76);
    doc.text(`Payment Method: ${c.paymentProvider.toUpperCase()} (${c.paymentReference || 'Pending'})`, 18, 84);
    doc.text(`Payment Status: ${c.paymentStatus} | Campaign Status: ${c.status}`, 18, 92);
    doc.text(`Window: ${c.startDate.slice(0, 10)} to ${c.endDate.slice(0, 10)}`, 18, 100);
    doc.save(`advrt-ad-receipt-${c.id}.pdf`);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Megaphone className="w-6 h-6 text-[#F4B400]" />
            Advertiser Ad Booking & Sponsorship Portal
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Reserve premium placements across the Advrt Verse AI platform, track verified impressions & clicks, and manage billing.
          </p>
        </div>
        <div className="rounded-xl bg-[#071636] border border-white/10 px-4 py-2 text-xs text-slate-300">
          Live Exchange Rate: <span className="font-mono-num text-[#F4B400] font-bold">1 USD = {etbExchangeRate} ETB</span>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-300">{msg}</div>}
      {err && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">{err}</div>}

      <div className="grid lg:grid-cols-12 gap-8">
        {/* Booking Builder */}
        <form onSubmit={handleCreateCampaign} className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-white">1. Book a Sponsored Ad Placement</h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Company / Advertiser Name *</span>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Your Brand or Agency"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Contact Phone / Telegram</span>
              <input
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+251 ... or +1 ..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              />
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Campaign Headline *</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Summer Launch — 30% Off"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Destination Link (HTTPS) *</span>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://yourstore.com/offer"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">Short Promotional Copy</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Concise value proposition displayed with your banner"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
          </label>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Ad Placement Zone *</span>
              <select
                value={placementId}
                onChange={(e) => setPlacementId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              >
                {placements.filter((p) => p.active).map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.surface.toUpperCase()}] {p.name} ({p.recommendedSize})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Pricing Model</span>
              <select
                value={pricingModel}
                onChange={(e) => setPricingModel(e.target.value as typeof pricingModel)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              >
                <option value="daily">Daily (${selectedPlacement?.dailyUsd ?? 3}/day)</option>
                <option value="weekly">Weekly (${selectedPlacement?.weeklyUsd ?? 15}/week)</option>
                <option value="monthly">Monthly (${selectedPlacement?.monthlyUsd ?? 50}/month)</option>
                <option value="cpm">CPM Impressions (${selectedPlacement?.cpmUsd ?? 2}/1K views)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">
                {pricingModel === 'cpm' ? 'Thousands (min 5)' : 'Duration Units'}
              </span>
              <input
                type="number"
                min={pricingModel === 'cpm' ? 5 : 1}
                max={365}
                value={durationUnitCount}
                onChange={(e) => setDurationUnitCount(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white font-mono-num"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Currency</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'USD' | 'ETB')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              >
                <option value="USD">USD ($)</option>
                <option value="ETB">ETB (Birr)</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Coupon Code</span>
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="LAUNCH20"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white font-mono-num"
              />
            </label>
          </div>

          {/* Creative Media Upload */}
          <div className="rounded-xl bg-[#040C1E]/80 border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-white">Upload Creative (JPG, PNG, WEBP, GIF, MP4, WEBM)</p>
                <p className="text-[11px] text-slate-400">
                  Recommended dimensions: {selectedPlacement?.recommendedSize || '1200×320px'}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer">
                <Upload className="w-4 h-4 text-[#F4B400]" />
                {uploading ? 'Uploading...' : 'Upload Media'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
                  onChange={handleUploadMedia}
                  className="hidden"
                />
              </label>
            </div>
            {mediaUrl && (
              <div className="rounded-xl overflow-hidden border border-white/10 max-h-44 bg-black flex items-center justify-center">
                {mediaType === 'video' ? (
                  <video src={mediaUrl} controls className="max-h-44 w-full object-contain" />
                ) : (
                  <img src={mediaUrl} alt="Ad Preview" className="max-h-44 object-contain" />
                )}
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-center">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">Payment Gateway Method</span>
              <select
                value={paymentProvider}
                onChange={(e) => setPaymentProvider(e.target.value as typeof paymentProvider)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              >
                <option value="paypal">PayPal / Debit & Credit Card</option>
                <option value="stripe">Stripe Card Checkout</option>
                <option value="telebirr">Telebirr (ETB Mobile Money)</option>
                <option value="cbe_birr">CBE Birr</option>
                <option value="bank_transfer">Bank Transfer Reference</option>
              </select>
            </label>

            {priceCalc && (
              <div className="rounded-xl bg-[#071636] border border-[#F4B400]/30 p-3.5 text-right">
                <p className="text-[11px] text-slate-400">Calculated Campaign Total</p>
                <p className="font-mono-num text-xl font-bold text-[#F4B400]">
                  ${priceCalc.totalAmountUsd.toFixed(2)} USD
                </p>
                <p className="font-mono-num text-xs text-slate-300">
                  ≈ {priceCalc.totalAmountEtb.toLocaleString()} ETB
                  {priceCalc.discountUsd > 0 ? ` (Saved $${priceCalc.discountUsd.toFixed(2)})` : ''}
                </p>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !mediaUrl}
            className="btn-gold w-full py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Create Ad Order & Proceed to Payment
          </button>
        </form>

        {/* Payment Gateway & Placement Guide */}
        <div className="lg:col-span-5 space-y-6">
          <div className="warm-surface rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#F4B400]" />
              2. Complete Payment Securely
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Use the official PayPal button below for international Debit/Credit Cards or PayPal checkout. After payment, paste your transaction ID next to your campaign order so our finance team activates it immediately.
            </p>
            <div className="flex justify-center py-2">
              <PayPalCheckoutButton />
            </div>
            <div className="rounded-xl bg-[#040C1E]/85 border border-white/10 p-3.5 text-xs text-slate-300 space-y-1">
              <p className="font-semibold text-white">Local Ethiopian Payments (ETB)</p>
              <p>Telebirr / CBE Birr / Commercial Bank Transfer orders remain in <strong>Pending Approval</strong> until verified by Finance Admin with your transaction reference number.</p>
            </div>
          </div>

          <div className="glass-surface rounded-2xl p-5 space-y-3">
            <h3 className="font-display font-bold text-white text-sm">Available Intro Placement Rates</h3>
            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {placements.filter((p) => p.active).map((p) => (
                <div key={p.id} className="rounded-xl bg-[#040C1E]/75 border border-white/10 p-3 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{p.name}</p>
                    <p className="text-[11px] text-slate-400">{p.surface} · {p.recommendedSize}</p>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <p className="text-[#F4B400] font-bold">${p.weeklyUsd}/wk</p>
                    <p className="text-[10px] text-slate-400">${p.monthlyUsd}/mo</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Advertiser's Existing Campaigns */}
      <div className="glass-surface rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-white">My Advertising Campaigns ({campaigns.length})</h2>
        {campaigns.length === 0 ? (
          <p className="text-xs text-slate-400">You have not created any sponsored ad campaigns yet.</p>
        ) : (
          <div className="space-y-4">
            {campaigns.map((c) => {
              const ctr = c.impressions > 0 ? ((c.clicks / c.impressions) * 100).toFixed(2) : '0.00';
              return (
                <div key={c.id} className="rounded-xl bg-[#040C1E]/90 border border-white/10 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-24 h-16 rounded-lg bg-[#071636] overflow-hidden shrink-0 border border-white/10">
                      {c.mediaType === 'video' ? (
                        <video src={c.mediaUrl} muted className="w-full h-full object-cover" />
                      ) : (
                        <img src={c.mediaUrl} alt={c.title} className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white text-sm">{c.title}</span>
                        <span className="px-2 py-0.5 rounded bg-[#F4B400]/20 text-[#F4B400] text-[10px] font-bold">
                          {c.status}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300 text-[10px] font-mono-num">
                          ${c.totalAmountUsd.toFixed(2)} · {c.paymentStatus.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {c.placementId} · {c.pricingModel.toUpperCase()} · {c.startDate.slice(0, 10)} → {c.endDate.slice(0, 10)}
                      </p>
                      <p className="text-xs font-mono-num text-slate-300">
                        Impressions: {c.impressions} · Unique: {c.uniqueImpressions} · Clicks: {c.clicks} · CTR: {ctr}%
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {c.paymentStatus === 'unpaid' && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={refInputs[c.id] || ''}
                          onChange={(e) => setRefInputs((p) => ({ ...p, [c.id]: e.target.value }))}
                          placeholder="PayPal / Telebirr Ref ID"
                          className="px-2.5 py-1.5 rounded-lg bg-[#071636] border border-white/15 text-xs text-white w-44"
                        />
                        <button
                          type="button"
                          onClick={() => handleSubmitPaymentRef(c.id)}
                          className="btn-gold px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Submit Ref
                        </button>
                      </div>
                    )}
                    {(c.status === 'Active' || c.status === 'Paused') && (
                      <button
                        type="button"
                        onClick={() => handleTogglePause(c.id)}
                        className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        {c.status === 'Active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        {c.status === 'Active' ? 'Pause' : 'Resume'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => downloadReceiptPdf(c)}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF Receipt
                    </button>
                    <a
                      href={c.targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-white/5 text-slate-300 hover:text-white"
                      title="Open Target URL"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
