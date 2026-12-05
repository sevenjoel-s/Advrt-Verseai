import React, { useState } from 'react';
import { Download, FileText, Film, Loader2, Mic, Music, Sparkles } from 'lucide-react';
import { ADVERTISING_STYLES, VOICE_OPTIONS, VOICE_STYLES } from '../../data/catalog.ts';
import { apiFetch } from '../../lib/api.ts';
import { saveProjectDoc } from '../../lib/firestoreRepo.ts';
import { useAuth } from '../../context/AuthContext.tsx';

export function ScriptWriterStudioView({
  onSendScriptToVideo,
}: {
  onSendScriptToVideo: (scriptText: string) => void;
}) {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [title, setTitle] = useState('New Product Commercial');
  const [businessName, setBusinessName] = useState('');
  const [productName, setProductName] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(60);
  const [style, setStyle] = useState(ADVERTISING_STYLES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scriptData, setScriptData] = useState<{
    headline: string;
    hook: string;
    callToAction: string;
    fullVoiceoverScript: string;
    scenes: Array<{
      sceneNumber: number;
      sectionName: string;
      durationSeconds: number;
      visualPrompt: string;
      narration: string;
      onScreenText: string;
    }>;
  } | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(1, 'generate an AI commercial script')) return;
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ script: NonNullable<typeof scriptData> }>('/api/ai/script', {
        method: 'POST',
        body: JSON.stringify({
          title,
          businessName: businessName || 'Brand',
          productName: productName || 'Product',
          productDescription,
          durationSeconds,
          style,
        }),
      });
      setScriptData(res.script);
      await refreshBilling();
      await saveProjectDoc({
        userId: user.uid,
        title: `${title} (${durationSeconds}s Script)`,
        type: 'script',
        status: 'completed',
        targetDurationSeconds: durationSeconds,
        style,
        summary: res.script.headline,
        payload: res.script as unknown as Record<string, unknown>,
        creditCost: 1,
        isFavorite: false,
        isArchived: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Script generation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">AI Script Writer</h1>
        <p className="text-sm text-slate-400 mt-1">
          Generate timed 15s to 180s commercial scripts with scene narration, visual cues, and calls to action.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleGenerate} className="lg:col-span-4 glass-surface rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Script Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>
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
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Product / Service</label>
            <input
              type="text"
              required
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Key Message & Benefits</label>
            <textarea
              rows={3}
              required
              value={productDescription}
              onChange={(e) => setProductDescription(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Duration</label>
              <select
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Number(e.target.value))}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white font-mono-num"
              >
                {[15, 30, 60, 90, 120, 150, 180].map((s) => (
                  <option key={s} value={s}>{s} seconds</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Style</label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                {ADVERTISING_STYLES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full btn-gold py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            Generate Script (1 credit)
          </button>
        </form>

        <div className="lg:col-span-8 glass-surface rounded-2xl p-6 space-y-4">
          {scriptData ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">{scriptData.headline}</h2>
                  <p className="text-xs text-[#F4B400] mt-0.5">CTA: {scriptData.callToAction}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSendScriptToVideo(scriptData.fullVoiceoverScript)}
                  className="btn-gold px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5" />
                  Produce in Video Studio
                </button>
              </div>
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {scriptData.scenes.map((sc) => (
                  <div key={sc.sceneNumber} className="rounded-xl bg-[#040C1E] border border-white/10 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#1E90FF]">
                        Scene {sc.sceneNumber} · {sc.sectionName}
                      </span>
                      <span className="font-mono-num text-slate-400">{sc.durationSeconds}s</span>
                    </div>
                    <p className="text-xs text-slate-400">Visual: {sc.visualPrompt}</p>
                    <p className="text-sm text-white">“{sc.narration}”</p>
                    <p className="text-[11px] text-[#F4B400]">On-screen text: {sc.onScreenText}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="min-h-[280px] flex flex-col items-center justify-center text-center space-y-2">
              <FileText className="w-8 h-8 text-slate-500" />
              <p className="text-sm text-slate-300">Generate a structured scene-by-scene commercial script</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function VoiceAndMusicStudioView() {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [voiceText, setVoiceText] = useState(
    'Introducing precision performance built for every mile. Experience effortless speed, sculpted comfort, and timeless design.'
  );
  const [voiceName, setVoiceName] = useState('Kore');
  const [voiceStyle, setVoiceStyle] = useState('Professional');
  const [voLoading, setVoLoading] = useState(false);
  const [voResult, setVoResult] = useState<{ url: string; durationSeconds: number; filename: string } | null>(null);

  const [musicPrompt, setMusicPrompt] = useState(
    'Uplifting modern corporate electronic commercial soundtrack with crisp piano and warm synth pads'
  );
  const [fullLength, setFullLength] = useState(false);
  const [musicLoading, setMusicLoading] = useState(false);
  const [musicResult, setMusicResult] = useState<{
    url: string;
    durationSeconds: number;
    filename: string;
    lyrics: string;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);

  const handleGenerateVoiceover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(3, 'generate an AI voiceover')) return;
    if (!user) return;
    setVoLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ audio: NonNullable<typeof voResult> }>('/api/ai/voiceover', {
        method: 'POST',
        body: JSON.stringify({ text: voiceText, voiceName, style: voiceStyle }),
      });
      setVoResult(res.audio);
      await refreshBilling();
      await saveProjectDoc({
        userId: user.uid,
        title: `Voiceover · ${voiceName} (${voiceStyle})`,
        type: 'voiceover',
        status: 'completed',
        actualDurationSeconds: res.audio.durationSeconds,
        outputUrl: res.audio.url,
        summary: voiceText.slice(0, 120),
        creditCost: 3,
        isFavorite: false,
        isArchived: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voiceover generation failed.');
    } finally {
      setVoLoading(false);
    }
  };

  const handleGenerateMusic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(fullLength ? 10 : 5, 'generate an AI music track')) return;
    if (!user) return;
    setMusicLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ track: NonNullable<typeof musicResult> }>('/api/ai/music', {
        method: 'POST',
        body: JSON.stringify({ prompt: musicPrompt, fullLength }),
      });
      setMusicResult(res.track);
      await refreshBilling();
      await saveProjectDoc({
        userId: user.uid,
        title: `Music Track · ${musicPrompt.slice(0, 40)}`,
        type: 'music',
        status: 'completed',
        actualDurationSeconds: res.track.durationSeconds,
        outputUrl: res.track.url,
        summary: musicPrompt,
        creditCost: fullLength ? 10 : 5,
        isFavorite: false,
        isArchived: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Music generation failed.');
    } finally {
      setMusicLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">AI Voiceover & Music Studio</h1>
        <p className="text-sm text-slate-400 mt-1">
          Produce studio-grade WAV commercial voiceovers and custom Lyria MP3 music beds.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <form onSubmit={handleGenerateVoiceover} className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Mic className="w-5 h-5 text-[#1E90FF]" />
            <h2 className="font-display text-lg font-bold">AI Voiceover Studio (WAV)</h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Narration Script</label>
            <textarea
              rows={4}
              required
              value={voiceText}
              onChange={(e) => setVoiceText(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Voice Talent</label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Delivery Style</label>
              <select
                value={voiceStyle}
                onChange={(e) => setVoiceStyle(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-xs text-white"
              >
                {VOICE_STYLES.map((vs) => (
                  <option key={vs} value={vs}>{vs}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={voLoading}
            className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {voLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
            Generate Voiceover (3 credits)
          </button>

          {voResult && (
            <div className="pt-4 border-t border-white/10 space-y-2">
              <audio controls src={voResult.url} className="w-full" />
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono-num">Duration: {voResult.durationSeconds}s</span>
                <a href={`${voResult.url}?download=1`} download className="text-[#F4B400] hover:underline inline-flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" /> Download WAV
                </a>
              </div>
            </div>
          )}
        </form>

        <form onSubmit={handleGenerateMusic} className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Music className="w-5 h-5 text-[#F4B400]" />
            <h2 className="font-display text-lg font-bold">Music & Sound Studio (Lyria)</h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Music Mood & Instrumentation</label>
            <textarea
              rows={4}
              required
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={fullLength}
                onChange={(e) => setFullLength(e.target.checked)}
                className="accent-[#F4B400]"
              />
              Full-length track via Lyria Pro (10 credits; default 30s clip is 5 credits)
            </label>
          </div>

          <button
            type="submit"
            disabled={musicLoading}
            className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {musicLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
            Generate Music Track
          </button>

          {musicResult && (
            <div className="pt-4 border-t border-white/10 space-y-2">
              <audio controls src={musicResult.url} className="w-full" />
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono-num">Duration: {musicResult.durationSeconds}s</span>
                <a href={`${musicResult.url}?download=1`} download className="text-[#F4B400] hover:underline inline-flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" /> Download MP3
                </a>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

export function MarketingAssistantView() {
  const { user, refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [businessName, setBusinessName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<{
    summary: string;
    strategyPillars: Array<{ title: string; detail: string }>;
    campaignIdeas: string[];
    adHeadlines: string[];
    emailSubjectLines: string[];
    sevenDayCalendar: Array<{ day: string; channel: string; topic: string }>;
  } | null>(null);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(1, 'generate a marketing campaign plan')) return;
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ result: NonNullable<typeof campaign> }>('/api/ai/marketing', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'assistant',
          businessName,
          prompt,
        }),
      });
      setCampaign(res.result);
      await refreshBilling();
      await saveProjectDoc({
        userId: user.uid,
        title: `Campaign Plan · ${businessName || prompt.slice(0, 35)}`,
        type: 'campaign',
        status: 'completed',
        summary: res.result.summary,
        payload: res.result as unknown as Record<string, unknown>,
        creditCost: 1,
        isFavorite: false,
        isArchived: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Marketing assistant failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">AI Marketing Assistant</h1>
        <p className="text-sm text-slate-400 mt-1">
          Build campaign strategies, ad headlines, email sequences, and 7-day launch calendars saved straight to your workspace.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleAsk} className="lg:col-span-4 glass-surface rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Business / Brand</label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Lumin Botanicals"
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Campaign Goal & Brief</label>
            <textarea
              rows={4}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe your product, launch timeline, promo offer, and target customer..."
              className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full btn-gold py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Generate Campaign Plan (1 credit)
          </button>
        </form>

        <div className="lg:col-span-8 glass-surface rounded-2xl p-6 space-y-5">
          {campaign ? (
            <>
              <div>
                <h2 className="font-display text-lg font-bold text-white">Executive Strategy</h2>
                <p className="text-sm text-slate-300 mt-1 leading-relaxed">{campaign.summary}</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {campaign.strategyPillars.map((p) => (
                  <div key={p.title} className="rounded-xl bg-[#040C1E] border border-white/10 p-4">
                    <p className="font-semibold text-sm text-[#F4B400]">{p.title}</p>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">{p.detail}</p>
                  </div>
                ))}
              </div>
              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl bg-[#040C1E] border border-white/10 p-4 space-y-2">
                  <p className="font-semibold text-[#1E90FF]">Ad Headlines</p>
                  {campaign.adHeadlines.map((h) => <p key={h} className="text-slate-200">• {h}</p>)}
                </div>
                <div className="rounded-xl bg-[#040C1E] border border-white/10 p-4 space-y-2">
                  <p className="font-semibold text-[#1E90FF]">Email Subject Lines</p>
                  {campaign.emailSubjectLines.map((s) => <p key={s} className="text-slate-200">• {s}</p>)}
                </div>
              </div>
              <div className="rounded-xl bg-[#040C1E] border border-white/10 p-4 space-y-2">
                <p className="text-xs font-semibold text-white">7-Day Launch Calendar</p>
                <div className="divide-y divide-white/5 text-xs">
                  {campaign.sevenDayCalendar.map((row) => (
                    <div key={row.day} className="py-2 flex items-center justify-between gap-4">
                      <span className="font-mono-num text-[#F4B400] w-20 shrink-0">{row.day}</span>
                      <span className="text-[#1E90FF] w-28 shrink-0">{row.channel}</span>
                      <span className="text-slate-300 flex-1">{row.topic}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="min-h-[280px] flex flex-col items-center justify-center text-center space-y-2">
              <Sparkles className="w-8 h-8 text-slate-500" />
              <p className="text-sm text-slate-300">Ask the AI Marketing Assistant to architect your next campaign</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
