import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Scissors,
  Sliders,
  Trash2,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  ADVERTISING_STYLES,
  VIDEO_CREATION_METHODS,
  VIDEO_DURATION_OPTIONS,
  VOICE_OPTIONS,
  VOICE_STYLES,
} from '../../data/catalog.ts';
import { apiFetch, uploadMediaFile } from '../../lib/api.ts';
import { BrandKitDoc, saveProjectDoc } from '../../lib/firestoreRepo.ts';
import { useAuth } from '../../context/AuthContext.tsx';

export interface VideoScene {
  id: string;
  sceneNumber: number;
  sectionName: string;
  durationSeconds: number;
  visualPrompt: string;
  narration: string;
  onScreenText: string;
  cameraMotion: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'static';
  transition: 'fade' | 'wipeleft' | 'slideright' | 'dissolve';
  imageUrl?: string;
  clipUrl?: string;
}

export interface VideoJob {
  jobId: string;
  title: string;
  businessName: string;
  productName: string;
  style: string;
  creationMethod: string;
  engineMode: 'studio_cinema' | 'omni_video';
  aspectRatio: '16:9' | '9:16' | '1:1';
  resolution: '720p' | '1080p';
  targetDurationSeconds: number;
  actualDurationSeconds?: number;
  phase:
    | 'queued'
    | 'preparing_script'
    | 'creating_storyboard'
    | 'generating_scenes'
    | 'producing_voiceover'
    | 'editing_video'
    | 'rendering'
    | 'completed'
    | 'failed';
  progress: number;
  statusMessage: string;
  scenes: VideoScene[];
  headline?: string;
  callToAction?: string;
  fullVoiceoverScript?: string;
  voiceoverUrl?: string;
  musicUrl?: string;
  captionsUrl?: string;
  finalVideoUrl?: string;
  thumbnailUrl?: string;
  estimatedCredits: number;
  error?: string;
  createdAt: string;
}

interface VideoStudioProps {
  brandKits: BrandKitDoc[];
  seedPrompt?: string;
  seedScript?: string;
  initialJobId?: string;
}

const PHASE_STEPS: Array<{ key: VideoJob['phase']; label: string }> = [
  { key: 'queued', label: 'Queued' },
  { key: 'preparing_script', label: 'Preparing script' },
  { key: 'creating_storyboard', label: 'Creating storyboard' },
  { key: 'generating_scenes', label: 'Generating scenes' },
  { key: 'producing_voiceover', label: 'Producing voiceover' },
  { key: 'editing_video', label: 'Editing video' },
  { key: 'rendering', label: 'Rendering MP4' },
  { key: 'completed', label: 'Completed' },
];

export function VideoStudio({
  brandKits,
  seedPrompt,
  seedScript,
  initialJobId,
}: VideoStudioProps) {
  const { user, account, refreshBilling, requireCreditsOrPromptPayment } = useAuth();

  // Brief form state
  const [title, setTitle] = useState('Flagship Commercial Campaign');
  const [businessName, setBusinessName] = useState('');
  const [productName, setProductName] = useState('');
  const [productDescription, setProductDescription] = useState(seedPrompt || '');
  const [objective, setObjective] = useState('Drive direct sales and brand awareness');
  const [targetAudience, setTargetAudience] = useState('Digital shoppers and decision makers');
  const [country, setCountry] = useState('United States');
  const [language, setLanguage] = useState('English');
  const [durationSeconds, setDurationSeconds] = useState(60);
  const [style, setStyle] = useState(ADVERTISING_STYLES[0]);
  const [creationMethod, setCreationMethod] = useState(VIDEO_CREATION_METHODS[0]);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [engineMode, setEngineMode] = useState<'studio_cinema' | 'omni_video'>('studio_cinema');
  const [voiceName, setVoiceName] = useState('Kore');
  const [voiceStyle, setVoiceStyle] = useState('Professional');
  const [musicMode, setMusicMode] = useState<'ambient_bed' | 'lyria' | 'none'>('ambient_bed');
  const [mainMessage, setMainMessage] = useState('');
  const [callToAction, setCallToAction] = useState('Shop Now at Our Store');
  const [website, setWebsite] = useState('');
  const [userScript, setUserScript] = useState(seedScript || '');
  const [selectedKitId, setSelectedKitId] = useState<string>('');
  const [productUploadUrl, setProductUploadUrl] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [estimatedCredits, setEstimatedCredits] = useState(33);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active jobs & timeline editor state
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [activeJob, setActiveJob] = useState<VideoJob | null>(null);
  const [editorMode, setEditorMode] = useState(false);
  const [editableScenes, setEditableScenes] = useState<VideoScene[]>([]);
  const [voiceVolume, setVoiceVolume] = useState(1.0);
  const [musicVolume, setMusicVolume] = useState(0.24);
  const [renderingEdit, setRenderingEdit] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (seedPrompt) setProductDescription(seedPrompt);
  }, [seedPrompt]);

  useEffect(() => {
    if (seedScript) {
      setUserScript(seedScript);
      setCreationMethod('Script-to-video');
    }
  }, [seedScript]);

  // Apply selected brand kit
  const selectedKit = brandKits.find((k) => k.id === selectedKitId);
  useEffect(() => {
    if (selectedKit) {
      if (!businessName) setBusinessName(selectedKit.businessName);
      if (!website && selectedKit.website) setWebsite(selectedKit.website);
    }
  }, [selectedKitId]);

  // Backend credit estimate
  useEffect(() => {
    let active = true;
    apiFetch<{ estimatedCredits: number }>('/api/billing/estimate', {
      method: 'POST',
      body: JSON.stringify({
        operation: 'video',
        durationSeconds,
        resolution,
        engineMode,
      }),
    })
      .then((res) => {
        if (active) setEstimatedCredits(res.estimatedCredits);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [durationSeconds, resolution, engineMode]);

  // Load existing jobs
  const loadJobs = async () => {
    try {
      const data = await apiFetch<{ jobs: VideoJob[] }>('/api/videos/jobs');
      setJobs(data.jobs);
      if (initialJobId) {
        const match = data.jobs.find((j) => j.jobId === initialJobId);
        if (match) {
          setActiveJob(match);
          setEditableScenes(match.scenes);
        }
      } else if (!activeJob && data.jobs.length > 0) {
        setActiveJob(data.jobs[0]);
        setEditableScenes(data.jobs[0].scenes);
      }
    } catch {
      // ignore initial load error
    }
  };

  useEffect(() => {
    void loadJobs();
  }, [initialJobId]);

  // Poll active in-progress job
  useEffect(() => {
    if (!activeJob || activeJob.phase === 'completed' || activeJob.phase === 'failed') {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const data = await apiFetch<{ job: VideoJob }>(`/api/videos/jobs/${activeJob.jobId}`);
        setActiveJob(data.job);
        setJobs((prev) => prev.map((j) => (j.jobId === data.job.jobId ? data.job : j)));

        if (data.job.phase === 'completed') {
          setEditableScenes(data.job.scenes);
          await refreshBilling();
          if (user) {
            await saveProjectDoc({
              id: `proj_${data.job.jobId}`,
              userId: user.uid,
              title: data.job.title,
              type: 'video',
              status: 'completed',
              targetDurationSeconds: data.job.targetDurationSeconds,
              actualDurationSeconds: data.job.actualDurationSeconds,
              jobId: data.job.jobId,
              aspectRatio: data.job.aspectRatio,
              style: data.job.style,
              thumbnailUrl: data.job.thumbnailUrl,
              outputUrl: data.job.finalVideoUrl,
              summary: data.job.headline || data.job.statusMessage,
              creditCost: data.job.estimatedCredits,
              isFavorite: false,
              isArchived: false,
            });
          }
        } else if (data.job.phase === 'failed') {
          await refreshBilling();
        }
      } catch {
        // retry on next tick
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [activeJob?.jobId, activeJob?.phase]);

  const handleProductUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadMediaFile(file);
      setProductUploadUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleStartProduction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireCreditsOrPromptPayment(estimatedCredits, 'produce this commercial video')) return;
    if (!user) return;
    setErrorMsg(null);
    setSavedNotice(null);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ job: VideoJob; creditsRemaining: number }>('/api/videos/generate', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || 'Commercial Video Campaign',
          businessName: businessName.trim() || selectedKit?.businessName || 'Brand',
          productName: productName.trim() || 'Featured Product',
          productDescription: productDescription.trim() || productName.trim(),
          objective,
          targetAudience,
          country,
          language,
          durationSeconds,
          style,
          creationMethod,
          aspectRatio,
          resolution,
          engineMode,
          voiceName,
          voiceStyle,
          musicMode,
          mainMessage: mainMessage.trim() || productDescription.trim(),
          callToAction,
          website,
          userScript,
          productUploadUrl,
          brandKit: selectedKit
            ? {
                primaryColor: selectedKit.primaryColor,
                secondaryColor: selectedKit.secondaryColor,
                accentColor: selectedKit.accentColor,
                website: selectedKit.website,
                logoUrl: selectedKit.logoUrl,
              }
            : undefined,
        }),
      });

      setActiveJob(res.job);
      setJobs((prev) => [res.job, ...prev]);
      setEditorMode(false);
      await refreshBilling();
      await saveProjectDoc({
        id: `proj_${res.job.jobId}`,
        userId: user.uid,
        title: res.job.title,
        type: 'video',
        status: 'queued',
        targetDurationSeconds: res.job.targetDurationSeconds,
        jobId: res.job.jobId,
        aspectRatio: res.job.aspectRatio,
        style: res.job.style,
        creditCost: res.job.estimatedCredits,
        isFavorite: false,
        isArchived: false,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start video job.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      const data = await apiFetch<{ job: VideoJob }>(`/api/videos/jobs/${jobId}/cancel`, {
        method: 'POST',
      });
      setActiveJob(data.job);
      setJobs((prev) => prev.map((j) => (j.jobId === jobId ? data.job : j)));
      await refreshBilling();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancel failed.');
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setErrorMsg(null);
    try {
      const data = await apiFetch<{ job: VideoJob }>(`/api/videos/jobs/${jobId}/retry`, {
        method: 'POST',
      });
      setActiveJob(data.job);
      setJobs((prev) => prev.map((j) => (j.jobId === jobId ? data.job : j)));
      await refreshBilling();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  const handleDuplicateJob = async (jobId: string) => {
    try {
      const data = await apiFetch<{ job: VideoJob }>(`/api/videos/jobs/${jobId}/duplicate`, {
        method: 'POST',
      });
      setJobs((prev) => [data.job, ...prev]);
      setActiveJob(data.job);
      setEditableScenes(data.job.scenes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Duplicate failed.');
    }
  };

  // Multi-Track Timeline Editor actions
  const moveScene = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= editableScenes.length) return;
    const copy = [...editableScenes];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setEditableScenes(copy.map((s, i) => ({ ...s, sceneNumber: i + 1 })));
  };

  const splitScene = (idx: number) => {
    const sc = editableScenes[idx];
    if (!sc || sc.durationSeconds < 6) return;
    const halfA = Math.floor(sc.durationSeconds / 2);
    const halfB = sc.durationSeconds - halfA;
    const partA: VideoScene = { ...sc, durationSeconds: halfA };
    const partB: VideoScene = {
      ...sc,
      id: `${sc.id}_b_${Date.now()}`,
      sectionName: `${sc.sectionName} (Part 2)`,
      durationSeconds: halfB,
    };
    const next = [...editableScenes];
    next.splice(idx, 1, partA, partB);
    setEditableScenes(next.map((s, i) => ({ ...s, sceneNumber: i + 1 })));
  };

  const removeScene = (idx: number) => {
    if (editableScenes.length <= 1) return;
    const next = editableScenes.filter((_, i) => i !== idx);
    setEditableScenes(next.map((s, i) => ({ ...s, sceneNumber: i + 1 })));
  };

  const handleRenderEditedTimeline = async () => {
    if (!activeJob || editableScenes.length === 0) return;
    if (!requireCreditsOrPromptPayment(10, 're-render the edited timeline')) return;
    setRenderingEdit(true);
    setErrorMsg(null);
    setSavedNotice(null);
    try {
      const data = await apiFetch<{ job: VideoJob }>(
        `/api/videos/jobs/${activeJob.jobId}/render-timeline`,
        {
          method: 'POST',
          body: JSON.stringify({
            scenes: editableScenes,
            musicVolume,
            voiceVolume,
          }),
        }
      );
      setActiveJob(data.job);
      setJobs((prev) => prev.map((j) => (j.jobId === data.job.jobId ? data.job : j)));
      setSavedNotice('Edited timeline rendered and saved as new MP4.');
      await refreshBilling();
      if (user) {
        await saveProjectDoc({
          id: `proj_${data.job.jobId}`,
          userId: user.uid,
          title: data.job.title,
          type: 'video',
          status: 'completed',
          actualDurationSeconds: data.job.actualDurationSeconds,
          outputUrl: data.job.finalVideoUrl,
          thumbnailUrl: data.job.thumbnailUrl,
          isFavorite: false,
          isArchived: false,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to render edited timeline.');
    } finally {
      setRenderingEdit(false);
    }
  };

  const editedTotalSeconds = editableScenes.reduce((sum, s) => sum + Number(s.durationSeconds || 0), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">AI Video Studio (60–180s)</h1>
          <p className="text-sm text-slate-400 mt-1">
            Multi-scene commercial production with script, storyboard, voiceover, music, subtitles, and FFmpeg MP4 export.
          </p>
        </div>
        {activeJob && activeJob.scenes.length > 0 && (
          <div className="flex items-center gap-2 p-1 rounded-xl bg-[#071636] border border-white/10">
            <button
              type="button"
              onClick={() => setEditorMode(false)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                !editorMode ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
              }`}
            >
              Production Brief
            </button>
            <button
              type="button"
              onClick={() => {
                setEditableScenes(activeJob.scenes);
                setEditorMode(true);
              }}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                editorMode ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
              }`}
            >
              Multi-Track Video Editor
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3 text-sm text-red-200">
          {errorMsg}
        </div>
      )}
      {savedNotice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-200">
          {savedNotice}
        </div>
      )}

      {!editorMode ? (
        <div className="grid xl:grid-cols-12 gap-6 items-start">
          {/* Brief Form */}
          <form onSubmit={handleStartProduction} className="xl:col-span-7 glass-surface rounded-2xl p-6 space-y-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Advertising Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F4B400] focus:outline-none"
                  placeholder="e.g. Summer Flagship Launch"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Apply Brand Kit</label>
                <select
                  value={selectedKitId}
                  onChange={(e) => setSelectedKitId(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F4B400] focus:outline-none"
                >
                  <option value="">No Brand Kit</option>
                  {brandKits.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.businessName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Business Name</label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F4B400] focus:outline-none"
                  placeholder="e.g. Northbridge Athletics"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Product or Service Name</label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F4B400] focus:outline-none"
                  placeholder="e.g. Stride Carbon Running Shoe"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Product Description & Key Selling Points
              </label>
              <textarea
                rows={3}
                required
                value={productDescription}
                onChange={(e) => setProductDescription(e.target.value)}
                className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F4B400] focus:outline-none"
                placeholder="Describe what you are advertising, its benefits, and the visual atmosphere..."
              />
            </div>

            {/* Duration Presets & Custom 60-180s Slider */}
            <div className="rounded-xl bg-[#040C1E]/75 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Exact Final Video Duration</span>
                <span className="font-mono-num text-sm font-bold text-[#F4B400]">
                  {durationSeconds}s ({Math.floor(durationSeconds / 60)}m {durationSeconds % 60}s)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {VIDEO_DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.seconds}
                    type="button"
                    onClick={() => setDurationSeconds(opt.seconds)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono-num font-medium cursor-pointer ${
                      durationSeconds === opt.seconds
                        ? 'bg-[#F4B400] text-[#040C1E]'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10 border border-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={60}
                max={180}
                step={5}
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Number(e.target.value))}
                className="w-full accent-[#F4B400]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Creation Method</label>
                <select
                  value={creationMethod}
                  onChange={(e) => setCreationMethod(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F4B400] focus:outline-none"
                >
                  {VIDEO_CREATION_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Advertising Style</label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F4B400] focus:outline-none"
                >
                  {ADVERTISING_STYLES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Aspect Ratio</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16' | '1:1')}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="9:16">9:16 Vertical Reels/TikTok</option>
                  <option value="1:1">1:1 Square Feed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Export Resolution</label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Production Engine</label>
                <select
                  value={engineMode}
                  onChange={(e) => setEngineMode(e.target.value as 'studio_cinema' | 'omni_video')}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="studio_cinema">Studio Cinema (AI Frames + Motion)</option>
                  <option value="omni_video">Omni Flash Native Video Clips</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Voiceover Talent</label>
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Voice Style</label>
                <select
                  value={voiceStyle}
                  onChange={(e) => setVoiceStyle(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  {VOICE_STYLES.map((vs) => (
                    <option key={vs} value={vs}>{vs}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Background Music</label>
                <select
                  value={musicMode}
                  onChange={(e) => setMusicMode(e.target.value as 'ambient_bed' | 'lyria' | 'none')}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="ambient_bed">Studio Commercial Music Bed</option>
                  <option value="lyria">Lyria AI Custom Track (Paid Key)</option>
                  <option value="none">Voiceover Only</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Audience</label>
                <input
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Country / Market</label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Language</label>
                <input
                  type="text"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Call-to-Action</label>
                <input
                  type="text"
                  value={callToAction}
                  onChange={(e) => setCallToAction(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Website or Contact</label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://yourbrand.com"
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Product Photo / Visual Reference (Optional)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-medium cursor-pointer">
                  <Upload className="w-4 h-4 text-[#F4B400]" />
                  {uploadingPhoto ? 'Uploading...' : 'Upload Product Image'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleProductUpload} className="hidden" />
                </label>
                {productUploadUrl && (
                  <div className="flex items-center gap-2 text-xs text-emerald-300">
                    <img src={productUploadUrl} alt="Product reference" className="w-9 h-9 rounded object-cover border border-white/15" />
                    <span>Reference attached</span>
                  </div>
                )}
              </div>
            </div>

            {creationMethod === 'Script-to-video' || userScript ? (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Custom Script Outline</label>
                <textarea
                  rows={3}
                  value={userScript}
                  onChange={(e) => setUserScript(e.target.value)}
                  className="w-full rounded-xl bg-[#040C1E] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                  placeholder="Paste your narration or scene outline..."
                />
              </div>
            ) : null}

            <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-xs text-slate-300">
                Estimated Cost:{' '}
                <span className="font-mono-num font-bold text-[#F4B400]">{estimatedCredits} credits</span>
                <span className="text-slate-500"> · Available: {account?.creditsBalance ?? 0}</span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="btn-gold px-6 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
                Produce {durationSeconds}s Commercial
              </button>
            </div>
          </form>

          {/* Right Column: Live Production Monitor & Video Preview */}
          <div className="xl:col-span-5 space-y-6">
            {activeJob ? (
              <div className="glass-surface rounded-2xl p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#1E90FF] font-mono-num">
                      {activeJob.targetDurationSeconds}s · {activeJob.aspectRatio} · {activeJob.resolution}
                    </p>
                    <h2 className="font-display text-lg font-bold text-white mt-0.5">{activeJob.title}</h2>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!['completed', 'failed'].includes(activeJob.phase) && (
                      <button
                        type="button"
                        onClick={() => handleCancelJob(activeJob.jobId)}
                        className="p-2 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/25 cursor-pointer"
                        title="Cancel Job & Refund Credits"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                    {activeJob.phase === 'failed' && (
                      <button
                        type="button"
                        onClick={() => handleRetryJob(activeJob.jobId)}
                        className="p-2 rounded-lg bg-[#F4B400]/20 text-[#F4B400] hover:bg-[#F4B400]/30 cursor-pointer"
                        title="Retry Job"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDuplicateJob(activeJob.jobId)}
                      className="p-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10 cursor-pointer"
                      title="Duplicate Project"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar & Phase Stepper */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{activeJob.statusMessage}</span>
                    <span className="font-mono-num text-[#F4B400]">{activeJob.progress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#040C1E] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        activeJob.phase === 'failed'
                          ? 'bg-red-500'
                          : activeJob.phase === 'completed'
                            ? 'bg-emerald-500'
                            : 'bg-[#F4B400]'
                      }`}
                      style={{ width: `${activeJob.progress}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {PHASE_STEPS.map((step) => {
                    const currentIdx = PHASE_STEPS.findIndex((p) => p.key === activeJob.phase);
                    const stepIdx = PHASE_STEPS.findIndex((p) => p.key === step.key);
                    const done = activeJob.phase === 'completed' || (currentIdx > stepIdx && activeJob.phase !== 'failed');
                    const active = activeJob.phase === step.key;
                    return (
                      <div
                        key={step.key}
                        className={`px-2.5 py-1.5 rounded-lg border ${
                          active
                            ? 'border-[#F4B400]/60 bg-[#F4B400]/10 text-[#F4B400]'
                            : done
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : 'border-white/5 bg-[#040C1E]/50 text-slate-500'
                        }`}
                      >
                        {step.label}
                      </div>
                    );
                  })}
                </div>

                {/* Final Verified Video Player */}
                {activeJob.phase === 'completed' && activeJob.finalVideoUrl && (
                  <div className="space-y-3 pt-2 border-t border-white/10">
                    <video
                      key={activeJob.finalVideoUrl}
                      controls
                      poster={activeJob.thumbnailUrl}
                      src={activeJob.finalVideoUrl}
                      className="w-full rounded-xl bg-black border border-white/10 max-h-72"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                      <span className="font-mono-num">
                        Verified Duration: {Math.round(activeJob.actualDurationSeconds ?? activeJob.targetDurationSeconds)}s
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditableScenes(activeJob.scenes);
                            setEditorMode(true);
                          }}
                          className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                          Edit Timeline
                        </button>
                        <a
                          href={`${activeJob.finalVideoUrl}?download=1`}
                          download
                          className="btn-gold px-3.5 py-2 rounded-lg font-bold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download MP4
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {/* Storyboard Preview */}
                {activeJob.scenes.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <p className="text-xs font-semibold text-slate-300">
                      Storyboard ({activeJob.scenes.length} Scenes)
                    </p>
                    <div className="grid grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                      {activeJob.scenes.map((sc) => (
                        <div key={sc.id} className="rounded-lg bg-[#040C1E] border border-white/10 overflow-hidden">
                          {sc.imageUrl ? (
                            <img src={sc.imageUrl} alt={sc.sectionName} className="w-full h-16 object-cover" />
                          ) : (
                            <div className="w-full h-16 bg-[#071636] flex items-center justify-center text-[10px] text-slate-500">
                              Frame {sc.sceneNumber}
                            </div>
                          )}
                          <div className="p-1.5">
                            <p className="text-[10px] font-semibold text-white truncate">
                              {sc.sceneNumber}. {sc.sectionName}
                            </p>
                            <p className="text-[10px] font-mono-num text-slate-400">{sc.durationSeconds}s</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-surface rounded-2xl p-8 text-center space-y-3">
                <Play className="w-8 h-8 text-[#F4B400] mx-auto" />
                <h3 className="font-display font-bold text-white">Ready to Produce</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Configure your campaign brief and choose a 60–180 second duration to watch the multi-scene production pipeline assemble your commercial.
                </p>
              </div>
            )}

            {/* Recent Render Queue */}
            {jobs.length > 0 && (
              <div className="glass-surface rounded-2xl p-5 space-y-3">
                <h3 className="text-xs font-semibold text-slate-300">Recent Video Productions</h3>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {jobs.map((j) => (
                    <button
                      key={j.jobId}
                      type="button"
                      onClick={() => {
                        setActiveJob(j);
                        setEditableScenes(j.scenes);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        activeJob?.jobId === j.jobId
                          ? 'border-[#F4B400]/60 bg-[#F4B400]/10'
                          : 'border-white/10 bg-[#040C1E]/60 hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{j.title}</p>
                        <p className="text-[11px] text-slate-400 font-mono-num">
                          {j.targetDurationSeconds}s · {j.phase.replace('_', ' ')}
                        </p>
                      </div>
                      <span className="text-xs font-mono-num text-[#F4B400] shrink-0">{j.progress}%</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Multi-Track Browser Video Editor */
        <div className="glass-surface rounded-2xl p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Multi-Track Editor · {activeJob?.title}
              </h2>
              <p className="text-xs text-slate-400 font-mono-num mt-0.5">
                {editableScenes.length} Scenes · Total Edited Duration: {editedTotalSeconds}s · 10 credits per re-render
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Volume2 className="w-4 h-4 text-[#1E90FF]" />
                <span>Voice</span>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={voiceVolume}
                  onChange={(e) => setVoiceVolume(Number(e.target.value))}
                  className="w-20 accent-[#1E90FF]"
                />
                <span>Music</span>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={musicVolume}
                  onChange={(e) => setMusicVolume(Number(e.target.value))}
                  className="w-20 accent-[#F4B400]"
                />
              </div>
              <button
                type="button"
                onClick={handleRenderEditedTimeline}
                disabled={renderingEdit}
                className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {renderingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
                Render Edited MP4
              </button>
            </div>
          </div>

          {activeJob?.finalVideoUrl && (
            <div className="grid lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-6">
                <video
                  key={activeJob.finalVideoUrl}
                  controls
                  src={activeJob.finalVideoUrl}
                  className="w-full rounded-xl bg-black border border-white/10 max-h-64"
                />
              </div>
              <div className="lg:col-span-6 space-y-3 text-xs">
                {activeJob.voiceoverUrl && (
                  <div className="rounded-xl bg-[#040C1E] border border-white/10 p-3">
                    <p className="font-semibold text-[#1E90FF] mb-1.5">Voiceover Track (WAV)</p>
                    <audio controls src={activeJob.voiceoverUrl} className="w-full h-9" />
                  </div>
                )}
                {activeJob.musicUrl && (
                  <div className="rounded-xl bg-[#040C1E] border border-white/10 p-3">
                    <p className="font-semibold text-[#F4B400] mb-1.5">Music Track</p>
                    <audio controls src={activeJob.musicUrl} className="w-full h-9" />
                  </div>
                )}
                {activeJob.captionsUrl && (
                  <a
                    href={`${activeJob.captionsUrl}?download=1`}
                    download
                    className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white underline"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download SRT Captions
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Scene Cards on Timeline */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-300">Video & Caption Track (Reorder, Trim, Split, Edit Text)</p>
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {editableScenes.map((sc, idx) => (
                <div key={sc.id} className="rounded-xl bg-[#040C1E] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F4B400]">
                      Scene {idx + 1} · {sc.sectionName}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveScene(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                        title="Move Earlier"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveScene(idx, 1)}
                        disabled={idx === editableScenes.length - 1}
                        className="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                        title="Move Later"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => splitScene(idx)}
                        disabled={sc.durationSeconds < 6}
                        className="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                        title="Split Scene"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeScene(idx)}
                        disabled={editableScenes.length <= 1}
                        className="p-1 rounded bg-red-500/15 text-red-300 hover:bg-red-500/25 disabled:opacity-30 cursor-pointer"
                        title="Delete Scene"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {sc.imageUrl && (
                    <img src={sc.imageUrl} alt={sc.sectionName} className="w-full h-28 object-cover rounded-lg" />
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Duration (sec)</label>
                      <input
                        type="number"
                        min={3}
                        max={30}
                        value={sc.durationSeconds}
                        onChange={(e) => {
                          const val = Math.max(3, Math.min(30, Number(e.target.value) || 5));
                          setEditableScenes((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, durationSeconds: val } : item))
                          );
                        }}
                        className="w-full rounded-lg bg-[#071636] border border-white/10 px-2.5 py-1.5 text-xs font-mono-num text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Camera Motion</label>
                      <select
                        value={sc.cameraMotion}
                        onChange={(e) =>
                          setEditableScenes((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, cameraMotion: e.target.value as VideoScene['cameraMotion'] }
                                : item
                            )
                          )
                        }
                        className="w-full rounded-lg bg-[#071636] border border-white/10 px-2 py-1.5 text-xs text-white"
                      >
                        <option value="zoom_in">Zoom In</option>
                        <option value="zoom_out">Zoom Out</option>
                        <option value="pan_left">Pan Left</option>
                        <option value="pan_right">Pan Right</option>
                        <option value="static">Static</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">On-Screen Title</label>
                    <input
                      type="text"
                      value={sc.onScreenText}
                      onChange={(e) =>
                        setEditableScenes((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, onScreenText: e.target.value } : item))
                        )
                      }
                      className="w-full rounded-lg bg-[#071636] border border-white/10 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Caption / Narration</label>
                    <textarea
                      rows={2}
                      value={sc.narration}
                      onChange={(e) =>
                        setEditableScenes((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, narration: e.target.value } : item))
                        )
                      }
                      className="w-full rounded-lg bg-[#071636] border border-white/10 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
