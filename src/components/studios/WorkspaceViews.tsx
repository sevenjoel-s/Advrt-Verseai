import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  LogOut,
  Megaphone,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { CURATED_TEMPLATES, PRICING_TIERS } from '../../data/catalog.ts';
import { apiFetch } from '../../lib/api.ts';
import {
  ProjectDoc,
  SupportTicketDoc,
  TemplateDoc,
  createSupportTicketDoc,
  deleteProjectDoc,
  fetchPublishedTemplates,
  patchProjectDoc,
  saveProjectDoc,
  saveTemplateDocAdmin,
  subscribeUserSupportTickets,
  updateSupportTicketAdmin,
  updateUserProfileDoc,
} from '../../lib/firestoreRepo.ts';
import {
  UserFileDoc,
  deleteUserFileFromFirebase,
  subscribeUserFiles,
  uploadUserFileToFirebase,
} from '../../lib/storageRepo.ts';
import { useAuth } from '../../context/AuthContext.tsx';

export type WorkspaceSection =
  | 'video'
  | 'image'
  | 'poster'
  | 'banner'
  | 'logo'
  | 'product'
  | 'social'
  | 'script'
  | 'voice'
  | 'marketing'
  | 'templates'
  | 'projects'
  | 'billing'
  | 'settings'
  | 'advertiser';

const CREDIT_PACK_CATALOG = [
  { id: 'pack_300', name: 'Starter Boost', credits: 300, priceUsd: 19 },
  { id: 'pack_1000', name: 'Campaign Pack', credits: 1000, priceUsd: 49 },
  { id: 'pack_3500', name: 'Agency Reserve', credits: 3500, priceUsd: 149 },
];

function downloadUrlWithAttachment(url: string): string {
  if (!url) return '';
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

// ---------------------------------------------------------------------------
// 1. Projects & Downloads Center
// ---------------------------------------------------------------------------
export function ProjectsAndDownloadsView({
  projects,
  onOpenVideoJob,
  onNavigate,
}: {
  projects: ProjectDoc[];
  onOpenVideoJob: (jobId: string) => void;
  onNavigate: (section: WorkspaceSection) => void;
}) {
  const { user, requireCreditsOrPromptPayment } = useAuth();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [tab, setTab] = useState<'active' | 'favorites' | 'archived'>('active');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cloudFiles, setCloudFiles] = useState<UserFileDoc[]>([]);
  const [uploadingCloud, setUploadingCloud] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [cloudErr, setCloudErr] = useState<string | null>(null);
  const [cloudMsg, setCloudMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    return subscribeUserFiles(user.uid, setCloudFiles, (err) => {
      console.warn('Cloud files subscription notice:', err.message);
    });
  }, [user]);

  const handleCloudUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCloud(true);
    setUploadPct(0);
    setCloudErr(null);
    setCloudMsg(null);
    try {
      const saved = await uploadUserFileToFirebase(file, {
        category: 'library',
        onProgress: setUploadPct,
      });
      setCloudMsg(`Uploaded "${saved.fileName}" to ${saved.storagePath}`);
    } catch (err) {
      setCloudErr(err instanceof Error ? err.message : 'Firebase Storage upload failed.');
    } finally {
      setUploadingCloud(false);
      e.target.value = '';
    }
  };

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (tab === 'archived' && !p.isArchived) return false;
      if (tab === 'active' && p.isArchived) return false;
      if (tab === 'favorites' && (!p.isFavorite || p.isArchived)) return false;
      if (typeFilter !== 'all' && p.type !== typeFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          (p.summary || '').toLowerCase().includes(q) ||
          p.type.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, tab, typeFilter, search]);

  const handleRenameSubmit = async (id: string) => {
    if (!renameText.trim()) return;
    setBusyId(id);
    try {
      await patchProjectDoc(id, { title: renameText.trim() });
      setRenamingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (proj: ProjectDoc) => {
    if (!user) return;
    setBusyId(proj.id);
    try {
      await saveProjectDoc({
        userId: user.uid,
        title: `${proj.title} (Copy)`,
        type: proj.type,
        status: proj.status,
        targetDurationSeconds: proj.targetDurationSeconds,
        actualDurationSeconds: proj.actualDurationSeconds,
        jobId: proj.jobId,
        aspectRatio: proj.aspectRatio,
        style: proj.style,
        thumbnailUrl: proj.thumbnailUrl,
        outputUrl: proj.outputUrl,
        summary: proj.summary,
        payload: proj.payload,
        isFavorite: false,
        isArchived: false,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">My Projects & Downloads</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage generated videos, images, posters, logos, voiceovers, and exportable files.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!requireCreditsOrPromptPayment(1, 'create a new campaign')) return;
            onNavigate('video');
          }}
          className="btn-gold px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Campaign
        </button>
      </div>

      {/* Firebase Storage + Firestore User Uploads */}
      <div className="glass-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Cloud File Uploads (Firebase Storage &amp; Firestore)
            </h2>
            <p className="text-xs text-slate-400">
              Files upload to <code className="text-slate-300">user-uploads/{user?.uid || 'uid'}/fileName</code> and save metadata in <code className="text-slate-300">users/{user?.uid || 'uid'}/files</code>.
            </p>
          </div>
          <label className="btn-gold px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer self-start shrink-0">
            {uploadingCloud ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploadingCloud ? `Uploading ${uploadPct}%` : 'Upload File'}
            <input type="file" onChange={handleCloudUpload} className="hidden" />
          </label>
        </div>

        {cloudErr && (
          <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-red-200">
            {cloudErr}
          </div>
        )}
        {cloudMsg && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">
            {cloudMsg}
          </div>
        )}

        {cloudFiles.length === 0 ? (
          <p className="text-xs text-slate-400">No cloud files uploaded yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {cloudFiles.map((cf) => (
              <div key={cf.id} className="rounded-xl bg-[#040C1E] border border-white/10 p-3 flex flex-col justify-between gap-2.5">
                <div className="space-y-1.5">
                  {cf.mimeType.startsWith('image/') && (
                    <img
                      src={cf.downloadUrl}
                      alt={cf.fileName}
                      className="w-full h-24 object-cover rounded-lg bg-[#071636]"
                    />
                  )}
                  <p className="text-xs font-semibold text-white truncate" title={cf.fileName}>
                    {cf.fileName}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-400">
                    {Math.max(1, Math.round(cf.bytes / 1024))} KB · {cf.mimeType.split('/')[1] || 'file'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 pt-1 border-t border-white/10">
                  <a
                    href={cf.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-center text-[11px] font-semibold text-[#F4B400] inline-flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3" /> Open
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(cf.downloadUrl);
                      setCloudMsg(`Copied download URL for ${cf.fileName}`);
                    }}
                    className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-slate-300 cursor-pointer"
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) return;
                      void deleteUserFileFromFirebase(user.uid, cf.id, cf.storagePath);
                    }}
                    className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                    title="Delete file"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filters Bar */}
      <div className="glass-surface rounded-2xl p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap gap-2">
          {(['active', 'favorites', 'archived'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                tab === t ? 'bg-[#F4B400] text-[#040C1E]' : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 flex-1 lg:max-w-xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-sm text-white"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-sm text-white"
          >
            <option value="all">All Asset Types</option>
            <option value="video">Video Ads</option>
            <option value="image">Images</option>
            <option value="poster">Posters</option>
            <option value="banner">Banners</option>
            <option value="logo">Logos</option>
            <option value="product_ad">Product Ads</option>
            <option value="social_ad">Social Ads</option>
            <option value="script">Scripts</option>
            <option value="voiceover">Voiceovers</option>
            <option value="music">Music Tracks</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
          <FolderOpen className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm text-slate-300">No matching projects found in this view.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((proj) => (
            <div key={proj.id} className="glass-surface rounded-2xl overflow-hidden flex flex-col">
              <div className="aspect-video bg-[#071636] relative overflow-hidden">
                {proj.thumbnailUrl ? (
                  <img
                    src={proj.thumbnailUrl}
                    alt={proj.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                    {proj.type.replace('_', ' ').toUpperCase()}
                  </div>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#1E90FF] font-medium capitalize">
                      {proj.type.replace('_', ' ')} · {proj.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => patchProjectDoc(proj.id, { isFavorite: !proj.isFavorite })}
                      aria-label="Toggle favorite"
                      className="text-slate-400 hover:text-[#F4B400] cursor-pointer"
                    >
                      <Star className={`w-4 h-4 ${proj.isFavorite ? 'fill-[#F4B400] text-[#F4B400]' : ''}`} />
                    </button>
                  </div>

                  {renamingId === proj.id ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="flex-1 px-2.5 py-1 rounded bg-[#040C1E] border border-white/20 text-sm text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameSubmit(proj.id)}
                        disabled={busyId === proj.id}
                        className="px-2.5 py-1 rounded bg-[#F4B400] text-[#040C1E] text-xs font-bold cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <h3 className="font-semibold text-base text-white truncate">{proj.title}</h3>
                  )}

                  {proj.summary && <p className="text-xs text-slate-400 line-clamp-2">{proj.summary}</p>}
                  {(proj.actualDurationSeconds || proj.targetDurationSeconds) && (
                    <p className="text-xs font-mono-num text-slate-400">
                      Duration: {proj.actualDurationSeconds || proj.targetDurationSeconds}s
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  {proj.jobId && (
                    <button
                      type="button"
                      onClick={() => onOpenVideoJob(proj.jobId!)}
                      className="px-3 py-1.5 rounded-lg bg-[#1E90FF]/20 hover:bg-[#1E90FF]/30 text-xs font-semibold text-[#1E90FF] cursor-pointer"
                    >
                      Edit Video
                    </button>
                  )}
                  {proj.outputUrl && (
                    <a
                      href={downloadUrlWithAttachment(proj.outputUrl)}
                      className="px-3 py-1.5 rounded-lg bg-[#F4B400]/15 hover:bg-[#F4B400]/25 text-xs font-semibold text-[#F4B400] inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(proj.id);
                      setRenameText(proj.title);
                    }}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                    title="Rename"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(proj)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer text-xs"
                    title="Duplicate"
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => patchProjectDoc(proj.id, { isArchived: !proj.isArchived })}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                    title={proj.isArchived ? 'Restore' : 'Archive'}
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProjectDoc(proj.id)}
                    className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer ml-auto"
                    title="Delete permanently"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Templates Marketplace
// ---------------------------------------------------------------------------
export function TemplatesMarketplaceView({
  onUseTemplate,
}: {
  onUseTemplate: (section: WorkspaceSection, seedPrompt: string) => void;
}) {
  const [remoteTemplates, setRemoteTemplates] = useState<TemplateDoc[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [previewTmpl, setPreviewTmpl] = useState<(typeof CURATED_TEMPLATES)[number] | TemplateDoc | null>(null);

  useEffect(() => {
    void fetchPublishedTemplates()
      .then(setRemoteTemplates)
      .catch(() => setRemoteTemplates([]));
  }, []);

  const allTemplates = useMemo(() => {
    const map = new Map<string, (typeof CURATED_TEMPLATES)[number] | TemplateDoc>();
    for (const t of CURATED_TEMPLATES) map.set(t.id, t);
    for (const t of remoteTemplates) map.set(t.id, t);
    return Array.from(map.values());
  }, [remoteTemplates]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(allTemplates.map((t) => t.category)))],
    [allTemplates]
  );

  const visible = useMemo(() => {
    return allTemplates.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allTemplates, category, search]);

  const resolveSection = (type: string): WorkspaceSection => {
    if (type === 'poster') return 'poster';
    if (type === 'banner') return 'banner';
    if (type === 'logo') return 'logo';
    if (type === 'social_ad') return 'social';
    if (type === 'image') return 'image';
    return 'video';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Templates Marketplace</h1>
          <p className="text-sm text-slate-400 mt-1">
            Launch pre-engineered commercial video, poster, and product ad blueprints in one click.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates..."
              className="pl-9 pr-3 py-2 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visible.map((t) => {
          const isFav = favorites.includes(t.id);
          return (
            <div key={t.id} className="glass-surface rounded-2xl overflow-hidden flex flex-col">
              <div className="aspect-video bg-[#071636] overflow-hidden relative">
                {t.previewImageUrl ? (
                  <img
                    src={t.previewImageUrl}
                    alt={t.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                    {t.type.toUpperCase()} TEMPLATE
                  </div>
                )}
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>
                      {t.category} · {t.durationSeconds ? `${t.durationSeconds}s` : t.aspectRatio || 'Multi-format'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFavorites((prev) =>
                          prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                        )
                      }
                      className="text-slate-400 hover:text-[#F4B400] cursor-pointer"
                    >
                      <Star className={`w-4 h-4 ${isFav ? 'fill-[#F4B400] text-[#F4B400]' : ''}`} />
                    </button>
                  </div>
                  <h3 className="font-display font-bold text-base text-white">{t.title}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{t.description}</p>
                  <p className="text-xs text-slate-400 pt-1">
                    By {t.creatorName} · {t.priceCredits === 0 ? 'Included' : `${t.priceCredits} credits`}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onUseTemplate(resolveSection(t.type), t.promptSeed || t.description)}
                    className="flex-1 btn-gold py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Use Template
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTmpl(t)}
                    className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white cursor-pointer"
                  >
                    Preview
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {previewTmpl && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-xl w-full glass-surface rounded-2xl overflow-hidden">
            {previewTmpl.previewImageUrl && (
              <img
                src={previewTmpl.previewImageUrl}
                alt={previewTmpl.title}
                referrerPolicy="no-referrer"
                className="w-full aspect-video object-cover"
              />
            )}
            <div className="p-6 space-y-4">
              <div>
                <p className="text-xs text-[#F4B400]">{previewTmpl.category}</p>
                <h3 className="font-display text-xl font-bold text-white mt-1">{previewTmpl.title}</h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">{previewTmpl.description}</p>
              {previewTmpl.promptSeed && (
                <div className="rounded-xl bg-[#040C1E] border border-white/10 p-3 text-xs text-slate-300">
                  Prompt Blueprint: {previewTmpl.promptSeed}
                </div>
              )}
              <div className="flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setPreviewTmpl(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 text-xs font-semibold text-white cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = previewTmpl;
                    setPreviewTmpl(null);
                    onUseTemplate(resolveSection(target.type), target.promptSeed || target.description);
                  }}
                  className="btn-gold px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Open in Studio
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Subscription, Credits & Billing Ledger
// ---------------------------------------------------------------------------
export function BillingAndCreditsView() {
  const { account, isUnlimitedFree, transactions, invoices, openPaymentModal } = useAuth();
  const [annual, setAnnual] = useState(false);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Subscription & AI Credits</h1>
          <p className="text-sm text-slate-400 mt-1">
            Current Plan:{' '}
            <span className="text-white font-semibold capitalize">
              {isUnlimitedFree ? 'Unlimited Free Forever' : account?.plan || 'free'}
            </span>{' '}
            · Balance:{' '}
            <span className="font-mono-num text-[#F4B400] font-semibold">
              {isUnlimitedFree ? 'Unlimited' : `${account?.creditsBalance ?? 0} credits`}
            </span>
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[#071636] border border-white/10 self-start">
          <button
            type="button"
            onClick={() => setAnnual(false)}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              !annual ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setAnnual(true)}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              annual ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
            }`}
          >
            Annual (Save 17%)
          </button>
        </div>
      </div>

      {isUnlimitedFree && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-display font-bold text-emerald-300 text-base">
              Unlimited Free Creation Forever Active
            </p>
            <p className="text-xs text-slate-200 mt-0.5">
              Your account ({account?.email}) has unlimited free AI video, image, poster, banner, logo, script, and audio generation forever with zero credit deductions.
            </p>
          </div>
          <span className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-200 text-xs font-bold whitespace-nowrap">
            VIP Unlimited Access
          </span>
        </div>
      )}

      {/* Plan Tiers */}
      <div className="grid md:grid-cols-3 lg:grid-cols-5 gap-4">
        {PRICING_TIERS.map((tier) => {
          const isCurrent = account?.plan === tier.id;
          const displayMonthly = annual ? Math.round(tier.annualUsd / 12) : tier.monthlyUsd;
          const exactAmountUsd =
            tier.id === 'free'
              ? annual
                ? 290
                : 29
              : annual
              ? tier.annualUsd
              : tier.monthlyUsd;
          const priceLabel =
            annual && tier.annualUsd > 0 ? `$${tier.annualUsd}/yr` : `$${tier.monthlyUsd}/mo`;
          return (
            <div
              key={tier.id}
              className={`glass-surface rounded-2xl p-5 flex flex-col justify-between ${
                isCurrent ? 'border-[#F4B400] ring-1 ring-[#F4B400]/40' : ''
              }`}
            >
              <div className="space-y-3">
                <div>
                  <h3 className="font-display font-bold text-lg text-white">{tier.name}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">{tier.audience}</p>
                </div>
                <div>
                  <span className="font-mono-num text-2xl font-bold text-white">${displayMonthly}</span>
                  <span className="text-xs text-slate-400"> / mo</span>
                  {annual && tier.annualUsd > 0 && (
                    <p className="text-[11px] text-[#F4B400] font-mono-num mt-0.5">
                      Billed ${tier.annualUsd} annually
                    </p>
                  )}
                </div>
                <div className="pt-2 border-t border-white/10 text-xs text-slate-300 space-y-1.5">
                  <p className="font-semibold text-white">{tier.credits}</p>
                  <p>{tier.videoLimit}</p>
                  <p>{tier.storage}</p>
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    openPaymentModal({
                      reason:
                        tier.monthlyUsd === 0 && (account?.creditsBalance ?? 0) <= 0
                          ? 'create_gate'
                          : 'plan_upgrade',
                      planId: tier.id === 'free' ? 'starter' : tier.id,
                      planName: tier.id === 'free' ? 'Starter' : tier.name,
                      billingCycle: annual ? 'annual' : 'monthly',
                      amountUsd: exactAmountUsd,
                      priceLabel:
                        tier.id === 'free'
                          ? annual
                            ? '$290/yr'
                            : '$29/mo'
                          : priceLabel,
                      creditsLabel: tier.credits,
                      message:
                        tier.id === 'free'
                          ? 'Free Plan includes 150 starter credits. Select Starter or another paid tier below to pay via PayPal.'
                          : undefined,
                    })
                  }
                  className={`w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                    isCurrent
                      ? 'bg-white/10 text-[#F4B400] border border-[#F4B400]/40'
                      : tier.popular
                      ? 'btn-gold'
                      : 'bg-white/5 hover:bg-white/10 border border-white/15 text-white'
                  }`}
                >
                  {tier.monthlyUsd === 0
                    ? isCurrent
                      ? 'Upgrade via PayPal'
                      : 'Select Free / Upgrade'
                    : isCurrent
                    ? 'Renew via PayPal'
                    : `Select ${tier.name} · $${exactAmountUsd}`}
                </button>
                <a
                  href={`https://www.paypal.com/ncp/payment/E5UA4KSL9FVFU?amount=${exactAmountUsd}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-center text-[11px] text-[#F4B400] hover:underline"
                >
                  PayPal Checkout Link →
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {/* Top-up Credit Packs */}
      <div className="space-y-4">
        <h2 className="font-display text-lg font-bold text-white">One-Time Credit Top-Up Packs</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {CREDIT_PACK_CATALOG.map((pack) => (
            <div key={pack.id} className="glass-surface rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-white">{pack.name}</p>
                <p className="font-mono-num text-sm text-[#F4B400] mt-0.5">{pack.credits} AI credits</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  openPaymentModal({
                    reason: 'credit_pack',
                    planId: pack.id,
                    planName: `${pack.name} (${pack.credits} Credits)`,
                    amountUsd: pack.priceUsd,
                    priceLabel: `$${pack.priceUsd}`,
                  })
                }
                className="btn-gold px-4 py-2 rounded-xl text-xs font-bold font-mono-num whitespace-nowrap cursor-pointer"
              >
                Buy ${pack.priceUsd} (PayPal)
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* PayPal & International Card Gateway */}
      <div className="warm-surface rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#F4B400]" />
            Direct PayPal & Card Checkout
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Pay directly using PayPal, Visa, Mastercard, or Debit Cards via the verified checkout gateway below. Invoices and AI credit allocations appear automatically in your ledger upon settlement.
          </p>
        </div>
        <div className="inline-flex flex-col items-center gap-2 rounded-xl bg-white p-3.5 text-slate-900 shadow-lg shrink-0">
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
      </div>

      {/* Invoices & Ledger */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-surface rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-white flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#1E90FF]" />
            Invoices & Receipts
          </h3>
          {invoices.length === 0 ? (
            <p className="text-xs text-slate-400">No billing invoices recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Invoice</th>
                    <th className="py-2 pr-3">Plan</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Credits</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200 font-mono-num">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2.5 pr-3">{inv.id}</td>
                      <td className="py-2.5 pr-3 capitalize font-sans">{inv.plan}</td>
                      <td className="py-2.5 pr-3">${inv.amountUsd}</td>
                      <td className="py-2.5 pr-3">+{inv.creditsGranted}</td>
                      <td className="py-2.5 capitalize font-sans">{inv.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="glass-surface rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-white">Credit Transaction Ledger</h3>
          {transactions.length === 0 ? (
            <p className="text-xs text-slate-400">No transactions yet.</p>
          ) : (
            <div className="max-h-80 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Operation</th>
                    <th className="py-2 pr-3">Delta</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {transactions.slice(0, 30).map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-white">{tx.note}</p>
                        <p className="text-[11px] text-slate-400">{tx.provider}</p>
                      </td>
                      <td
                        className={`py-2.5 pr-3 font-mono-num font-semibold ${
                          tx.delta >= 0 ? 'text-emerald-400' : 'text-slate-200'
                        }`}
                      >
                        {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                      </td>
                      <td className="py-2.5 capitalize text-slate-400">{tx.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Settings, Data Export & Support Help Center
// ---------------------------------------------------------------------------
export function SettingsAndHelpView({
  projects,
}: {
  projects: ProjectDoc[];
}) {
  const { user, account, isAdmin, transactions, invoices, logout, emailVerified, consentedMarketing, refreshBilling } = useAuth();
  const [displayName, setDisplayName] = useState(account?.displayName || user?.displayName || '');
  const [companyName, setCompanyName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [verifMsg, setVerifMsg] = useState<string | null>(null);
  const [verifErr, setVerifErr] = useState<string | null>(null);
  const [verifBusy, setVerifBusy] = useState(false);
  const [mktBusy, setMktBusy] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);
  const [ticketSent, setTicketSent] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketDoc[]>([]);

  useEffect(() => {
    if (!user) return;
    return subscribeUserSupportTickets(user.uid, isAdmin, setTickets);
  }, [user, isAdmin]);

  const handleRequestEmailVerification = async () => {
    setVerifBusy(true);
    setVerifMsg(null);
    setVerifErr(null);
    try {
      const res = await apiFetch<{ expiresInMinutes: number }>('/api/email/request-verification', {
        method: 'POST',
      });
      setVerifMsg(`Verification email dispatched to ${user?.email}. Link valid for ${res.expiresInMinutes} minutes.`);
    } catch (e) {
      setVerifErr(e instanceof Error ? e.message : 'Failed to send verification email.');
    } finally {
      setVerifBusy(false);
    }
  };

  const handleToggleMarketing = async (nextVal: boolean) => {
    setMktBusy(true);
    try {
      await apiFetch('/api/email/preferences', {
        method: 'POST',
        body: JSON.stringify({ consentedMarketing: nextVal }),
      });
      await refreshBilling();
    } finally {
      setMktBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !displayName.trim()) return;
    setSavingProfile(true);
    setProfileSaved(false);
    try {
      await updateUserProfileDoc(user.uid, { displayName: displayName.trim(), companyName });
      setProfileSaved(true);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExportAccountData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account,
      projects,
      transactions,
      invoices,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `advrt-verse-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subject.trim() || !message.trim()) return;
    setSendingTicket(true);
    setTicketSent(false);
    try {
      await createSupportTicketDoc({
        userId: user.uid,
        userEmail: user.email || '',
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubject('');
      setMessage('');
      setTicketSent(true);
    } finally {
      setSendingTicket(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-8">
      <div className="lg:col-span-6 space-y-6">
        <form onSubmit={handleSaveProfile} className="glass-surface rounded-2xl p-6 space-y-4">
          <h1 className="font-display text-xl font-bold text-white">Account Profile & Settings</h1>
          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">Signed-in Email</span>
            <input
              type="text"
              disabled
              value={user?.email || ''}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E]/60 border border-white/10 text-sm text-slate-400"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">Display Name</span>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">Company / Agency Name</span>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Optional"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
          </label>
          {profileSaved && <p className="text-xs text-emerald-400">Profile updated.</p>}
          <button
            type="submit"
            disabled={savingProfile}
            className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        <div className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-white">Email Verification & Preferences</h2>
            <span
              className={`px-2.5 py-0.5 rounded text-xs font-bold ${
                emailVerified ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {emailVerified ? 'Verified' : 'Unverified'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Verify ownership of <strong>{user?.email}</strong> to receive invoices, password resets, and platform security alerts.
          </p>
          {verifMsg && <p className="text-xs text-emerald-400">{verifMsg}</p>}
          {verifErr && <p className="text-xs text-red-400">{verifErr}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={verifBusy}
              onClick={handleRequestEmailVerification}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer"
            >
              {verifBusy ? 'Sending...' : 'Send / Resend Verification Email'}
            </button>
          </div>
          <label className="flex items-center justify-between gap-3 pt-3 border-t border-white/10 cursor-pointer text-xs text-slate-300">
            <span>Receive promotional updates, campaign templates, and product release emails</span>
            <input
              type="checkbox"
              disabled={mktBusy}
              checked={consentedMarketing}
              onChange={(e) => handleToggleMarketing(e.target.checked)}
              className="w-4 h-4 accent-[#F4B400]"
            />
          </label>
        </div>

        <div className="glass-surface rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Data Portability & Session</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Download a complete JSON archive of your saved projects, invoices, and credit ledger at any time.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExportAccountData}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#F4B400]" />
              Export Account Data (JSON)
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs font-semibold text-red-300 inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="lg:col-span-6 space-y-6">
        <form onSubmit={handleCreateTicket} className="glass-surface rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-white">Help Center & Support</h2>
          <p className="text-xs text-slate-400">
            Need help with a video render, custom template, or billing receipt? Submit a support request directly to the studio team.
          </p>
          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">Subject</span>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Question about 180s commercial rendering"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">Details</span>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Include your project title or job ID if applicable..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
          </label>
          {ticketSent && <p className="text-xs text-emerald-400">Support ticket submitted.</p>}
          <button
            type="submit"
            disabled={sendingTicket}
            className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            {sendingTicket ? 'Submitting...' : 'Submit Support Request'}
          </button>
        </form>

        <div className="glass-surface rounded-2xl p-6 space-y-3">
          <h3 className="font-display font-bold text-white">Your Support Tickets ({tickets.length})</h3>
          {tickets.length === 0 ? (
            <p className="text-xs text-slate-400">No support requests filed.</p>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {tickets.map((t) => (
                <div key={t.id} className="rounded-xl bg-[#040C1E] border border-white/10 p-3.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm text-white">{t.subject}</p>
                    <span className="text-xs capitalize text-[#F4B400]">{t.status.replace('_', ' ')}</span>
                  </div>
                  <p className="text-xs text-slate-400">{t.message}</p>
                  {t.adminNotes && (
                    <p className="text-xs text-[#1E90FF] pt-1 border-t border-white/5">
                      Response: {t.adminNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Admin Console (Restricted to verified admin email)
// ---------------------------------------------------------------------------
interface AdminOverviewResponse {
  accounts: Array<{
    uid: string;
    email: string;
    displayName: string;
    plan: string;
    creditsBalance: number;
    status: 'active' | 'suspended';
    totalVideos: number;
    totalImages: number;
  }>;
  jobs: Array<{
    jobId: string;
    userId: string;
    title: string;
    phase: string;
    progress: number;
    targetDurationSeconds: number;
    actualDurationSeconds?: number;
    finalVideoUrl?: string;
    error?: string;
    createdAt: string;
  }>;
  invoices: Array<{
    id: string;
    userId: string;
    plan: string;
    amountUsd: number;
    creditsGranted: number;
    status: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorEmail: string;
    action: string;
    target: string;
    details: string;
    createdAt: string;
  }>;
  providerSettings: {
    defaultTextModel: string;
    defaultImageModel: string;
    defaultVideoModel: string;
    defaultTtsModel: string;
    defaultMusicModel: string;
    enableOmniVideo: boolean;
    enableLyriaMusic: boolean;
    maintenanceMode: boolean;
  };
  metrics: {
    totalUsers: number;
    totalJobs: number;
    completedJobs: number;
    failedJobs: number;
    activeJobs: number;
    totalRevenueUsd: number;
    totalStorageMb: number;
  };
  geminiConfigured: boolean;
  stripeConfigured: boolean;
}

export function AdminConsoleView() {
  const { user, isAdmin } = useAuth();
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [tickets, setTickets] = useState<SupportTicketDoc[]>([]);
  const [tab, setTab] = useState<'users' | 'jobs' | 'billing' | 'settings' | 'templates' | 'tickets' | 'audit'>('users');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Template creation state
  const [tmplTitle, setTmplTitle] = useState('');
  const [tmplCategory, setTmplCategory] = useState('E-Commerce');
  const [tmplType, setTmplType] = useState<'video' | 'image' | 'poster' | 'banner' | 'logo' | 'social_ad'>('video');
  const [tmplDuration, setTmplDuration] = useState(60);
  const [tmplDesc, setTmplDesc] = useState('');
  const [tmplPrompt, setTmplPrompt] = useState('');
  const [tmplSaving, setTmplSaving] = useState(false);
  const [tmplMsg, setTmplMsg] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await apiFetch<AdminOverviewResponse>('/api/admin/overview');
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAdmin || !user) return;
    void loadOverview();
    return subscribeUserSupportTickets(user.uid, true, setTickets);
  }, [isAdmin, user]);

  if (!isAdmin) {
    return (
      <div className="glass-surface rounded-2xl p-8 text-center text-sm text-red-300">
        Administrator authorization required.
      </div>
    );
  }

  const adjustUser = async (uid: string, updates: { creditsDelta?: number; plan?: string; status?: 'active' | 'suspended' }) => {
    await apiFetch(`/api/admin/users/${uid}/adjust`, {
      method: 'POST',
      body: JSON.stringify(updates),
    });
    await loadOverview();
  };

  const retryJob = async (jobId: string) => {
    await apiFetch(`/api/admin/jobs/${jobId}/retry`, { method: 'POST' });
    await loadOverview();
  };

  const refundInv = async (invoiceId: string) => {
    await apiFetch(`/api/admin/invoices/${invoiceId}/refund`, { method: 'POST' });
    await loadOverview();
  };

  const saveSettings = async (patch: Partial<AdminOverviewResponse['providerSettings']>) => {
    await apiFetch('/api/admin/settings', {
      method: 'POST',
      body: JSON.stringify(patch),
    });
    await loadOverview();
  };

  const publishTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tmplTitle.trim() || !tmplDesc.trim()) return;
    setTmplSaving(true);
    setTmplMsg(null);
    try {
      await saveTemplateDocAdmin({
        title: tmplTitle.trim(),
        category: tmplCategory,
        type: tmplType,
        durationSeconds: tmplType === 'video' ? tmplDuration : 0,
        description: tmplDesc.trim(),
        promptSeed: tmplPrompt.trim() || tmplDesc.trim(),
        priceCredits: 0,
        creatorName: 'Advrt Verse Admin',
        isPublished: true,
      });
      setTmplTitle('');
      setTmplDesc('');
      setTmplPrompt('');
      setTmplMsg('Template published to marketplace.');
    } finally {
      setTmplSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#F4B400]" />
            Platform Administration Console
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Gemini Configured: {data?.geminiConfigured ? 'Yes' : 'No'} · Stripe Configured: {data?.stripeConfigured ? 'Yes' : 'No'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Metrics
        </button>
      </div>

      {err && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">{err}</div>}

      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
            {[
              ['Users', data.metrics.totalUsers],
              ['Total Jobs', data.metrics.totalJobs],
              ['Completed', data.metrics.completedJobs],
              ['Active', data.metrics.activeJobs],
              ['Failed', data.metrics.failedJobs],
              ['Revenue', `$${data.metrics.totalRevenueUsd}`],
              ['Storage', `${data.metrics.totalStorageMb} MB`],
            ].map(([label, val]) => (
              <div key={label as string} className="glass-surface rounded-xl p-4">
                <p className="text-[11px] text-slate-400">{label}</p>
                <p className="font-mono-num text-lg font-bold text-white mt-1">{val}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              ['users', 'Users & Credits'],
              ['jobs', 'Video Jobs'],
              ['billing', 'Billing & Refunds'],
              ['settings', 'AI Providers'],
              ['templates', 'Publish Template'],
              ['tickets', `Support (${tickets.length})`],
              ['audit', 'Audit Log'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id as typeof tab)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === id ? 'bg-[#F4B400] text-[#040C1E]' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'users' && (
            <div className="glass-surface rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-4">User</th>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4">Credits</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.accounts.map((acc) => (
                    <tr key={acc.uid}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-white">{acc.displayName}</p>
                        <p className="text-slate-400">{acc.email}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          value={acc.plan}
                          onChange={(e) => adjustUser(acc.uid, { plan: e.target.value })}
                          className="px-2 py-1 rounded bg-[#040C1E] border border-white/15 text-white capitalize"
                        >
                          <option value="free">free</option>
                          <option value="starter">starter</option>
                          <option value="creator">creator</option>
                          <option value="pro">pro</option>
                          <option value="agency">agency</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4 font-mono-num text-[#F4B400] font-semibold">
                        {acc.creditsBalance}
                      </td>
                      <td className="py-3 pr-4 capitalize text-slate-300">{acc.status}</td>
                      <td className="py-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => adjustUser(acc.uid, { creditsDelta: 250 })}
                          className="px-2.5 py-1 rounded bg-[#1E90FF]/20 text-[#1E90FF] font-semibold cursor-pointer"
                        >
                          +250 Credits
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            adjustUser(acc.uid, { status: acc.status === 'active' ? 'suspended' : 'active' })
                          }
                          className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                        >
                          {acc.status === 'active' ? 'Suspend' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'jobs' && (
            <div className="glass-surface rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-4">Job</th>
                    <th className="py-2 pr-4">Phase</th>
                    <th className="py-2 pr-4">Duration</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.jobs.map((j) => (
                    <tr key={j.jobId}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-white">{j.title}</p>
                        <p className="text-slate-400 font-mono-num">{j.jobId}</p>
                        {j.error && <p className="text-red-400 mt-0.5">{j.error}</p>}
                      </td>
                      <td className="py-3 pr-4 capitalize text-slate-200">
                        {j.phase.replace('_', ' ')} ({j.progress}%)
                      </td>
                      <td className="py-3 pr-4 font-mono-num">
                        {j.actualDurationSeconds || j.targetDurationSeconds}s
                      </td>
                      <td className="py-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => retryJob(j.jobId)}
                          className="px-2.5 py-1 rounded bg-[#F4B400]/20 text-[#F4B400] font-semibold cursor-pointer"
                        >
                          Retry
                        </button>
                        {j.finalVideoUrl && (
                          <a
                            href={j.finalVideoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded bg-white/5 text-white inline-flex items-center gap-1"
                          >
                            MP4 <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'billing' && (
            <div className="glass-surface rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-4">Invoice</th>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Credits</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono-num">
                  {data.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-3 pr-4">{inv.id}</td>
                      <td className="py-3 pr-4 capitalize font-sans">{inv.plan}</td>
                      <td className="py-3 pr-4">${inv.amountUsd}</td>
                      <td className="py-3 pr-4">{inv.creditsGranted}</td>
                      <td className="py-3 pr-4 capitalize font-sans">{inv.status}</td>
                      <td className="py-3 font-sans">
                        {inv.status === 'paid' && (
                          <button
                            type="button"
                            onClick={() => refundInv(inv.id)}
                            className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 font-semibold cursor-pointer"
                          >
                            Refund & Clawback
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'settings' && (
            <div className="glass-surface rounded-2xl p-6 space-y-4 max-w-2xl">
              <h2 className="font-display font-bold text-white">AI Routing & Feature Toggles</h2>
              <div className="space-y-3 text-sm">
                {[
                  ['enableOmniVideo', 'Enable Gemini Omni Flash Video Clips'],
                  ['enableLyriaMusic', 'Enable Lyria Music Generation'],
                  ['maintenanceMode', 'Maintenance Mode (Pause new renders)'],
                ].map(([key, label]) => {
                  const k = key as keyof Pick<
                    AdminOverviewResponse['providerSettings'],
                    'enableOmniVideo' | 'enableLyriaMusic' | 'maintenanceMode'
                  >;
                  const checked = data.providerSettings[k];
                  return (
                    <label key={key} className="flex items-center justify-between p-3 rounded-xl bg-[#040C1E] border border-white/10 cursor-pointer">
                      <span className="text-slate-200">{label}</span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => saveSettings({ [k]: e.target.checked })}
                        className="w-4 h-4 accent-[#F4B400]"
                      />
                    </label>
                  );
                })}
              </div>
              <div className="text-xs text-slate-400 space-y-1 pt-2 border-t border-white/10">
                <p>Default Text Model: {data.providerSettings.defaultTextModel}</p>
                <p>Default Image Model: {data.providerSettings.defaultImageModel}</p>
                <p>Default Video Model: {data.providerSettings.defaultVideoModel}</p>
                <p>Default TTS Model: {data.providerSettings.defaultTtsModel}</p>
                <p>Default Music Model: {data.providerSettings.defaultMusicModel}</p>
              </div>
            </div>
          )}

          {tab === 'templates' && (
            <form onSubmit={publishTemplate} className="glass-surface rounded-2xl p-6 space-y-4 max-w-2xl">
              <h2 className="font-display font-bold text-white">Publish Marketplace Template</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  required
                  value={tmplTitle}
                  onChange={(e) => setTmplTitle(e.target.value)}
                  placeholder="Template Title"
                  className="px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                />
                <input
                  type="text"
                  value={tmplCategory}
                  onChange={(e) => setTmplCategory(e.target.value)}
                  placeholder="Category"
                  className="px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                />
                <select
                  value={tmplType}
                  onChange={(e) => setTmplType(e.target.value as typeof tmplType)}
                  className="px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                >
                  <option value="video">Video Commercial</option>
                  <option value="image">Image Ad</option>
                  <option value="poster">Poster</option>
                  <option value="banner">Banner</option>
                  <option value="logo">Logo</option>
                  <option value="social_ad">Social Ad</option>
                </select>
                {tmplType === 'video' && (
                  <input
                    type="number"
                    min={60}
                    max={180}
                    value={tmplDuration}
                    onChange={(e) => setTmplDuration(Number(e.target.value))}
                    className="px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                  />
                )}
              </div>
              <textarea
                rows={2}
                required
                value={tmplDesc}
                onChange={(e) => setTmplDesc(e.target.value)}
                placeholder="Template description..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              />
              <textarea
                rows={2}
                value={tmplPrompt}
                onChange={(e) => setTmplPrompt(e.target.value)}
                placeholder="Prompt seed loaded into the target studio..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
              />
              {tmplMsg && <p className="text-xs text-emerald-400">{tmplMsg}</p>}
              <button
                type="submit"
                disabled={tmplSaving}
                className="btn-gold px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                {tmplSaving ? 'Publishing...' : 'Publish Template'}
              </button>
            </form>
          )}

          {tab === 'tickets' && (
            <div className="glass-surface rounded-2xl p-5 space-y-3">
              {tickets.length === 0 ? (
                <p className="text-xs text-slate-400">No support tickets.</p>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="rounded-xl bg-[#040C1E] border border-white/10 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-white">{t.subject}</p>
                        <p className="text-xs text-slate-400">{t.userEmail}</p>
                      </div>
                      <select
                        value={t.status}
                        onChange={(e) =>
                          updateSupportTicketAdmin(t.id, {
                            status: e.target.value as 'open' | 'in_progress' | 'resolved',
                          })
                        }
                        className="px-2.5 py-1 rounded bg-[#071636] border border-white/15 text-xs text-white"
                      >
                        <option value="open">open</option>
                        <option value="in_progress">in_progress</option>
                        <option value="resolved">resolved</option>
                      </select>
                    </div>
                    <p className="text-xs text-slate-300">{t.message}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'audit' && (
            <div className="glass-surface rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-4">Actor</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Target</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {data.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4">{log.actorEmail}</td>
                      <td className="py-2.5 pr-4 font-semibold text-white">{log.action}</td>
                      <td className="py-2.5 pr-4 font-mono-num">{log.target}</td>
                      <td className="py-2.5">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
