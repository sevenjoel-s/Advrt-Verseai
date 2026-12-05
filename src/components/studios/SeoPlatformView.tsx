import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  CheckCircle2,
  Code2,
  Download,
  FileText,
  Globe,
  Loader2,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';

interface SeoProject {
  id: string;
  name: string;
  url: string;
  category: string;
  targetKeywords: string[];
  lastScore?: number;
  lastAuditedAt?: string;
  updatedAt: string;
}

interface LiveAuditResponse {
  auditedUrl: string;
  finalUrl: string;
  statusCode: number;
  responseTimeMs: number;
  isHttps: boolean;
  htmlBytes: number;
  title: string;
  titleLength: number;
  metaDescription: string;
  metaDescriptionLength: number;
  canonicalUrl: string;
  metaRobots: string;
  viewportPresent: boolean;
  h1Count: number;
  h1Texts: string[];
  h2Count: number;
  totalImages: number;
  imagesWithoutAlt: number;
  openGraphTags: number;
  twitterCardPresent: boolean;
  jsonLdCount: number;
  internalLinksCount: number;
  externalLinksCount: number;
  measuredScore: number;
  checks: Array<{ name: string; status: 'pass' | 'warning' | 'fail'; detail: string }>;
  aiRecommendations?: {
    summary: string;
    priorityFixes: string[];
    improvedTitle: string;
    improvedMetaDescription: string;
  };
}

type SeoTab = 'audit' | 'keywords' | 'meta' | 'content' | 'technical' | 'schema' | 'aso' | 'projects';

export function SeoPlatformView() {
  const { refreshBilling, requireCreditsOrPromptPayment } = useAuth();
  const [tab, setTab] = useState<SeoTab>('audit');
  const [projects, setProjects] = useState<SeoProject[]>([]);

  // Live audit state
  const [auditUrl, setAuditUrl] = useState('https://advrtverse.ai');
  const [auditing, setAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState<LiveAuditResponse | null>(null);

  // AI Tool inputs & outputs
  const [topicOrUrl, setTopicOrUrl] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [targetMarket, setTargetMarket] = useState('Global');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiOutput, setAiOutput] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // New Project Form
  const [projName, setProjName] = useState('');
  const [projUrl, setProjUrl] = useState('');
  const [projCategory, setProjCategory] = useState('E-Commerce');

  const loadProjects = async () => {
    try {
      const res = await apiFetch<{ projects: SeoProject[] }>('/api/seo/projects');
      setProjects(res.projects || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  const handleRunLiveAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuditing(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ audit: LiveAuditResponse }>('/api/seo/audit', {
        method: 'POST',
        body: JSON.stringify({ url: auditUrl, includeAiAdvice: true }),
      });
      setAuditResult(res.audit);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'SEO inspection failed.');
    } finally {
      setAuditing(false);
    }
  };

  const handleSaveAuditAsProject = async () => {
    if (!auditResult) return;
    await apiFetch('/api/seo/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: auditResult.title || auditResult.finalUrl,
        url: auditResult.finalUrl,
        category: 'Audited Website',
        lastScore: auditResult.measuredScore,
        lastAuditedAt: new Date().toISOString(),
        metaTitle: auditResult.title,
        metaDescription: auditResult.metaDescription,
      }),
    });
    setMsg('Audit snapshot saved to My SEO Websites.');
    await loadProjects();
  };

  const runTool = async (tool: 'keywords' | 'meta' | 'content' | 'schema' | 'sitemap_robots' | 'aso') => {
    const input = topicOrUrl.trim() || auditUrl.trim();
    if (!input) {
      setErr('Enter a website URL, product topic, or app name.');
      return;
    }
    if (!requireCreditsOrPromptPayment(1, 'run AI SEO generation')) return;
    setAiBusy(true);
    setErr(null);
    setAiOutput(null);
    try {
      const res = await apiFetch<{ result: Record<string, unknown> }>('/api/seo/ai-tool', {
        method: 'POST',
        body: JSON.stringify({
          tool,
          topicOrUrl: input,
          businessName: businessName || 'Brand',
          targetMarket,
        }),
      });
      setAiOutput(res.result);
      await refreshBilling();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'SEO generator failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const exportAuditPdf = () => {
    if (!auditResult) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Advrt Verse AI — Measured Technical SEO Audit Report', 16, 20);
    doc.setFontSize(10);
    doc.text(`URL: ${auditResult.finalUrl}`, 16, 30);
    doc.text(`Measured Score: ${auditResult.measuredScore}/100 | HTTP ${auditResult.statusCode} | TTFB ${auditResult.responseTimeMs}ms`, 16, 38);
    doc.text(`Title (${auditResult.titleLength} chars): ${auditResult.title || 'Missing'}`, 16, 46);
    let y = 58;
    for (const c of auditResult.checks) {
      doc.text(`[${c.status.toUpperCase()}] ${c.name}: ${c.detail.slice(0, 80)}`, 16, y);
      y += 8;
    }
    doc.save(`seo-audit-${Date.now()}.pdf`);
  };

  const exportCsv = () => {
    if (!auditResult) return;
    const rows = [
      ['Check', 'Status', 'Measured Detail'],
      ...auditResult.checks.map((c) => [c.name, c.status, c.detail.replace(/"/g, '""')]),
    ];
    const csv = rows.map((r) => r.map((x) => `"${x}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `seo-audit-${Date.now()}.csv`;
    a.click();
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !projUrl.trim()) return;
    await apiFetch('/api/seo/projects', {
      method: 'POST',
      body: JSON.stringify({ name: projName.trim(), url: projUrl.trim(), category: projCategory }),
    });
    setProjName('');
    setProjUrl('');
    await loadProjects();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Search className="w-6 h-6 text-[#1E90FF]" />
            SEO & App Store Optimization (ASO) Studio
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Inspect live public HTML technical signals, optimize on-page metadata, build Schema JSON-LD, XML sitemaps, and Google Play / App Store ASO.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'audit', label: 'Live Technical Audit', icon: Globe },
          { id: 'keywords', label: 'Keyword Strategy', icon: Search },
          { id: 'meta', label: 'Meta & OpenGraph', icon: Sparkles },
          { id: 'content', label: 'Content Optimizer', icon: FileText },
          { id: 'technical', label: 'Sitemap & Robots.txt', icon: Code2 },
          { id: 'schema', label: 'Schema JSON-LD', icon: Code2 },
          { id: 'aso', label: 'App Store ASO', icon: Smartphone },
          { id: 'projects', label: `My Websites (${projects.length})`, icon: Plus },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id as SeoTab);
              setAiOutput(null);
              setErr(null);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === t.id ? 'bg-[#F4B400] text-[#040C1E]' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {err && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">{err}</div>}
      {msg && <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-300">{msg}</div>}

      {/* Live Audit Tab */}
      {tab === 'audit' && (
        <div className="space-y-6">
          <form onSubmit={handleRunLiveAudit} className="glass-surface rounded-2xl p-6 flex flex-col sm:flex-row gap-3">
            <input
              type="url"
              required
              value={auditUrl}
              onChange={(e) => setAuditUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 px-4 py-3 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
            <button
              type="submit"
              disabled={auditing}
              className="btn-gold px-6 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {auditing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
              {auditing ? 'Inspecting HTML...' : 'Run Live SEO Audit'}
            </button>
          </form>

          {auditResult && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="glass-surface rounded-xl p-4">
                  <p className="text-xs text-slate-400">Measured On-Page Score</p>
                  <p className="font-mono-num text-3xl font-bold text-[#F4B400] mt-1">
                    {auditResult.measuredScore}/100
                  </p>
                </div>
                <div className="glass-surface rounded-xl p-4">
                  <p className="text-xs text-slate-400">HTTP & Latency</p>
                  <p className="font-mono-num text-lg font-bold text-white mt-1">
                    {auditResult.statusCode} · {auditResult.responseTimeMs}ms
                  </p>
                </div>
                <div className="glass-surface rounded-xl p-4">
                  <p className="text-xs text-slate-400">Headings</p>
                  <p className="font-mono-num text-lg font-bold text-white mt-1">
                    {auditResult.h1Count} H1 · {auditResult.h2Count} H2
                  </p>
                </div>
                <div className="glass-surface rounded-xl p-4">
                  <p className="text-xs text-slate-400">Images Missing Alt</p>
                  <p className="font-mono-num text-lg font-bold text-white mt-1">
                    {auditResult.imagesWithoutAlt} / {auditResult.totalImages}
                  </p>
                </div>
                <div className="glass-surface rounded-xl p-4 flex flex-col justify-between gap-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={exportAuditPdf}
                      className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                    <button
                      type="button"
                      onClick={exportCsv}
                      className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> CSV
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveAuditAsProject}
                    className="btn-gold w-full py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Save to My Websites
                  </button>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-3">
                  <h2 className="font-display font-bold text-white">Measured Technical Checks</h2>
                  {auditResult.checks.map((c) => (
                    <div key={c.name} className="rounded-xl bg-[#040C1E]/85 border border-white/10 p-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-white">{c.name}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{c.detail}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                          c.status === 'pass'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : c.status === 'warning'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  ))}
                </div>

                {auditResult.aiRecommendations && (
                  <div className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-4">
                    <h2 className="font-display font-bold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#F4B400]" />
                      AI Optimization Recommendations
                    </h2>
                    <p className="text-xs text-slate-300 leading-relaxed">{auditResult.aiRecommendations.summary}</p>
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#F4B400]">Priority Technical Fixes</p>
                      <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                        {auditResult.aiRecommendations.priorityFixes.map((fix) => (
                          <li key={fix}>{fix}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-[#040C1E] border border-white/10 p-3.5 space-y-2 text-xs">
                      <p className="text-slate-400">Suggested Title Tag:</p>
                      <p className="font-semibold text-white">{auditResult.aiRecommendations.improvedTitle}</p>
                      <p className="text-slate-400 pt-1">Suggested Meta Description:</p>
                      <p className="text-slate-200">{auditResult.aiRecommendations.improvedMetaDescription}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* AI SEO & Technical Generator Tabs */}
      {['keywords', 'meta', 'content', 'technical', 'schema', 'aso'].includes(tab) && (
        <div className="space-y-6">
          <div className="glass-surface rounded-2xl p-6 space-y-4">
            <div className="grid sm:grid-cols-3 gap-4">
              <label className="sm:col-span-2 block space-y-1.5">
                <span className="text-xs text-slate-300">
                  {tab === 'technical'
                    ? 'Base Website Domain (e.g. https://yourdomain.com)'
                    : tab === 'aso'
                    ? 'Mobile App Name & Core Purpose'
                    : 'Website URL, Product, or Target Topic *'}
                </span>
                <input
                  type="text"
                  value={topicOrUrl}
                  onChange={(e) => setTopicOrUrl(e.target.value)}
                  placeholder={tab === 'technical' ? 'https://advrtverse.ai' : 'e.g., AI video commercial software for online stores'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-300">Brand / Market</span>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Brand name"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() =>
                runTool(tab === 'technical' ? 'sitemap_robots' : (tab as 'keywords' | 'meta' | 'content' | 'schema' | 'aso'))
              }
              className="btn-gold px-6 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              {aiBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {tab === 'technical' ? 'Generate Sitemap.xml & Robots.txt' : 'Generate with AI (1 credit)'}
            </button>
          </div>

          {aiOutput && (
            <div className="glass-surface rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-white">Generated Output</h3>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(JSON.stringify(aiOutput, null, 2))}
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold text-white cursor-pointer"
                >
                  Copy JSON
                </button>
              </div>
              <pre className="rounded-xl bg-[#040C1E] border border-white/10 p-4 text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap">
                {typeof aiOutput.sitemapXml === 'string'
                  ? `${aiOutput.sitemapXml}\n\n--- robots.txt ---\n\n${aiOutput.robotsTxt}`
                  : typeof aiOutput.jsonLdString === 'string'
                  ? aiOutput.jsonLdString
                  : JSON.stringify(aiOutput, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Saved Websites Tab */}
      {tab === 'projects' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddProject} className="lg:col-span-5 glass-surface rounded-2xl p-6 space-y-4">
            <h2 className="font-display font-bold text-white">Add Website or App to Monitor</h2>
            <input
              type="text"
              required
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="Project Name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
            <input
              type="url"
              required
              value={projUrl}
              onChange={(e) => setProjUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
            <input
              type="text"
              value={projCategory}
              onChange={(e) => setProjCategory(e.target.value)}
              placeholder="Category (SaaS, Store, App)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
            />
            <button type="submit" className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer">
              Save Website Project
            </button>
          </form>

          <div className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-3">
            <h2 className="font-display font-bold text-white">Saved SEO Projects</h2>
            {projects.length === 0 ? (
              <p className="text-xs text-slate-400">No websites saved yet.</p>
            ) : (
              projects.map((p) => (
                <div key={p.id} className="rounded-xl bg-[#040C1E] border border-white/10 p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-white text-sm truncate">{p.name}</p>
                    <p className="text-xs text-[#1E90FF] truncate">{p.url}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {p.category} {typeof p.lastScore === 'number' ? `· Last Score: ${p.lastScore}/100` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAuditUrl(p.url);
                        setTab('audit');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#1E90FF]/20 text-[#1E90FF] text-xs font-semibold cursor-pointer"
                    >
                      Audit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/seo/projects/${p.id}`, { method: 'DELETE' });
                        await loadProjects();
                      }}
                      className="p-1.5 rounded-lg bg-red-500/10 text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
