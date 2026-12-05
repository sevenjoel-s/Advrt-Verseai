import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

export const UNLIMITED_FREE_EMAIL = 'sevenjoel326@gmail.com';
export const UNLIMITED_DISPLAY_CREDITS = 999999;

export function isUnlimitedFreeEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === UNLIMITED_FREE_EMAIL;
}

export type PlanTier = 'free' | 'starter' | 'creator' | 'pro' | 'agency';

export type VideoJobPhase =
  | 'queued'
  | 'preparing_script'
  | 'creating_storyboard'
  | 'generating_scenes'
  | 'producing_voiceover'
  | 'editing_video'
  | 'rendering'
  | 'completed'
  | 'failed';

export interface VideoSceneItem {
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
  engineUsed?: 'omni' | 'cinema_motion';
}

export interface VideoJobRecord {
  jobId: string;
  userId: string;
  projectId?: string;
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
  phase: VideoJobPhase;
  progress: number;
  statusMessage: string;
  scenes: VideoSceneItem[];
  headline?: string;
  callToAction?: string;
  fullVoiceoverScript?: string;
  voiceName: string;
  voiceStyle: string;
  musicMode: 'lyria' | 'ambient_bed' | 'none';
  musicPrompt?: string;
  voiceoverUrl?: string;
  musicUrl?: string;
  captionsUrl?: string;
  finalVideoUrl?: string;
  thumbnailUrl?: string;
  estimatedCredits: number;
  actualCredits: number;
  transactionId?: string;
  cancelled: boolean;
  error?: string;
  brandKit?: {
    primaryColor?: string;
    secondaryColor?: string;
    accentColor?: string;
    website?: string;
    logoUrl?: string;
  };
  brief?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AccountRecord {
  uid: string;
  email: string;
  displayName: string;
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  creditsBalance: number;
  status: 'active' | 'suspended';
  totalVideos: number;
  totalImages: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreditTransaction {
  id: string;
  userId: string;
  operation: string;
  projectId?: string;
  provider: string;
  estimatedCredits: number;
  actualCredits: number;
  delta: number;
  status: 'reserved' | 'settled' | 'refunded' | 'purchased' | 'admin_adjustment';
  note: string;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  userId: string;
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  amountUsd: number;
  creditsGranted: number;
  status: 'paid' | 'refunded' | 'failed';
  webhookEventId?: string;
  createdAt: string;
}

export interface StoredFileMeta {
  id: string;
  userId: string;
  filename: string;
  subdir: 'media' | 'audio' | 'videos' | 'uploads';
  mimeType: string;
  bytes: number;
  url: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface ProviderSettings {
  defaultTextModel: string;
  defaultImageModel: string;
  defaultVideoModel: string;
  defaultTtsModel: string;
  defaultMusicModel: string;
  enableOmniVideo: boolean;
  enableLyriaMusic: boolean;
  maintenanceMode: boolean;
}

interface StoreState {
  accounts: Record<string, AccountRecord>;
  creditTransactions: CreditTransaction[];
  invoices: InvoiceRecord[];
  processedWebhookIds: string[];
  videoJobs: Record<string, VideoJobRecord>;
  files: Record<string, StoredFileMeta>;
  auditLogs: AuditLogRecord[];
  providerSettings: ProviderSettings;
}

export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
export const DB_DIR = path.join(STORAGE_ROOT, 'db');
export const MEDIA_DIR = path.join(STORAGE_ROOT, 'media');
export const AUDIO_DIR = path.join(STORAGE_ROOT, 'audio');
export const VIDEOS_DIR = path.join(STORAGE_ROOT, 'videos');
export const UPLOADS_DIR = path.join(STORAGE_ROOT, 'uploads');
export const TMP_DIR = path.join(STORAGE_ROOT, 'tmp');

for (const dir of [STORAGE_ROOT, DB_DIR, MEDIA_DIR, AUDIO_DIR, VIDEOS_DIR, UPLOADS_DIR, TMP_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const LEDGER_PATH = path.join(DB_DIR, 'ledger.json');

const DEFAULT_SETTINGS: ProviderSettings = {
  defaultTextModel: 'gemini-4-hydrogen',
  defaultImageModel: 'gemini-3.1-flash-lite-image',
  defaultVideoModel: 'gemini-omni-1.2-flash',
  defaultTtsModel: 'gemini-3.8-flash-lite-tts',
  defaultMusicModel: 'lyria-3-clip-preview',
  enableOmniVideo: true,
  enableLyriaMusic: true,
  maintenanceMode: false,
};

function loadState(): StoreState {
  try {
    if (fs.existsSync(LEDGER_PATH)) {
      const raw = fs.readFileSync(LEDGER_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      return {
        accounts: parsed.accounts ?? {},
        creditTransactions: parsed.creditTransactions ?? [],
        invoices: parsed.invoices ?? [],
        processedWebhookIds: parsed.processedWebhookIds ?? [],
        videoJobs: parsed.videoJobs ?? {},
        files: parsed.files ?? {},
        auditLogs: parsed.auditLogs ?? [],
        providerSettings: { ...DEFAULT_SETTINGS, ...(parsed.providerSettings ?? {}) },
      };
    }
  } catch (err) {
    console.error('Failed to load ledger state, initializing fresh store:', err);
  }
  return {
    accounts: {},
    creditTransactions: [],
    invoices: [],
    processedWebhookIds: [],
    videoJobs: {},
    files: {},
    auditLogs: [],
    providerSettings: DEFAULT_SETTINGS,
  };
}

let state: StoreState = loadState();

function persistState(): void {
  const tmpPath = `${LEDGER_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, LEDGER_PATH);
}

export const PLAN_CATALOG: Record<
  PlanTier,
  {
    name: string;
    audience: string;
    monthlyUsd: number;
    annualUsd: number;
    monthlyCredits: number;
    maxVideoSeconds: number;
    storageMb: number;
    features: string[];
  }
> = {
  free: {
    name: 'Free',
    audience: 'For evaluating the studio',
    monthlyUsd: 0,
    annualUsd: 0,
    monthlyCredits: 150,
    maxVideoSeconds: 90,
    storageMb: 500,
    features: ['150 starter AI credits', 'Standard 720p exports', 'Image, poster & script studios', 'Up to 90s video assembly'],
  },
  starter: {
    name: 'Starter',
    audience: 'For solo creators & local businesses',
    monthlyUsd: 29,
    annualUsd: 290,
    monthlyCredits: 600,
    maxVideoSeconds: 120,
    storageMb: 5000,
    features: ['600 AI credits / month', 'Up to 120s multi-scene video ads', '1080p Full HD exports', '1 Brand Kit & voiceover studio'],
  },
  creator: {
    name: 'Creator',
    audience: 'For growing e-commerce brands',
    monthlyUsd: 79,
    annualUsd: 790,
    monthlyCredits: 2000,
    maxVideoSeconds: 180,
    storageMb: 25000,
    features: ['2,000 AI credits / month', 'Full 60–180s commercial videos', '1080p renders + Omni video clips', 'Multi-track timeline editor'],
  },
  pro: {
    name: 'Professional',
    audience: 'For marketing teams & studios',
    monthlyUsd: 199,
    annualUsd: 1990,
    monthlyCredits: 6000,
    maxVideoSeconds: 180,
    storageMb: 100000,
    features: ['6,000 AI credits / month', 'Priority 60–180s production queue', '4K image & Full HD video renders', 'Commercial licensing & Brand Kits'],
  },
  agency: {
    name: 'Agency',
    audience: 'For high-volume ad agencies',
    monthlyUsd: 499,
    annualUsd: 4990,
    monthlyCredits: 18000,
    maxVideoSeconds: 180,
    storageMb: 500000,
    features: ['18,000 AI credits / month', 'Unlimited Brand Kits & shared assets', 'Dedicated batch campaign workflows', 'Priority rendering & support'],
  },
};

export const CREDIT_PACKS = [
  { id: 'pack_300', name: '300 AI Credits', credits: 300, priceUsd: 19 },
  { id: 'pack_1000', name: '1,000 AI Credits', credits: 1000, priceUsd: 49 },
  { id: 'pack_3500', name: '3,500 AI Credits', credits: 3500, priceUsd: 149 },
];

export function ensureAccount(uid: string, email: string, displayName?: string): AccountRecord {
  const existing = state.accounts[uid];
  const now = new Date().toISOString();
  const isUnlimited = isUnlimitedFreeEmail(email || existing?.email);

  if (existing) {
    let changed = false;
    if (email && existing.email !== email) {
      existing.email = email;
      changed = true;
    }
    if (isUnlimited && (existing.plan !== 'agency' || existing.creditsBalance < UNLIMITED_DISPLAY_CREDITS || existing.status !== 'active')) {
      existing.plan = 'agency';
      existing.status = 'active';
      existing.creditsBalance = UNLIMITED_DISPLAY_CREDITS;
      changed = true;
    }
    if (changed) {
      existing.updatedAt = now;
      persistState();
    }
    return existing;
  }
  const created: AccountRecord = {
    uid,
    email: email || 'user@advrtverse.ai',
    displayName: displayName || email?.split('@')[0] || 'Creator',
    plan: isUnlimited ? 'agency' : 'free',
    billingCycle: 'monthly',
    creditsBalance: isUnlimited ? UNLIMITED_DISPLAY_CREDITS : 150,
    status: 'active',
    totalVideos: 0,
    totalImages: 0,
    createdAt: now,
    updatedAt: now,
  };
  state.accounts[uid] = created;
  state.creditTransactions.unshift({
    id: uuidv4(),
    userId: uid,
    operation: isUnlimited ? 'unlimited_creator_grant' : 'welcome_bonus',
    provider: 'advrt_verse_billing',
    estimatedCredits: isUnlimited ? 0 : 150,
    actualCredits: isUnlimited ? 0 : 150,
    delta: isUnlimited ? 0 : 150,
    status: 'purchased',
    note: isUnlimited
      ? 'Unlimited Free Creation Forever account active'
      : 'Starter AI credits granted on account creation',
    createdAt: now,
  });
  persistState();
  return created;
}

export function calculateCreditCost(params: {
  operation: 'video' | 'video_rerender' | 'image' | 'voiceover' | 'music' | 'script' | 'marketing' | 'product_analysis';
  durationSeconds?: number;
  resolution?: string;
  engineMode?: 'studio_cinema' | 'omni_video';
  variations?: number;
  imageSize?: string;
  fullLengthMusic?: boolean;
}): number {
  switch (params.operation) {
    case 'video': {
      const dur = Math.max(60, Math.min(180, params.durationSeconds ?? 60));
      const base = Math.round(dur * 0.55); // 60s -> 33, 180s -> 99
      const resMult = params.resolution === '1080p' ? 1.25 : 1;
      const engineMult = params.engineMode === 'omni_video' ? 1.5 : 1;
      return Math.max(25, Math.round(base * resMult * engineMult));
    }
    case 'video_rerender':
      return 10;
    case 'image': {
      const count = Math.max(1, Math.min(4, params.variations ?? 1));
      const sizeExtra = params.imageSize === '4K' ? 4 : params.imageSize === '2K' ? 2 : 0;
      return count * (4 + sizeExtra);
    }
    case 'voiceover':
      return 3;
    case 'music':
      return params.fullLengthMusic ? 10 : 5;
    case 'script':
    case 'marketing':
    case 'product_analysis':
      return 1;
    default:
      return 2;
  }
}

export function reserveCredits(params: {
  uid: string;
  email: string;
  cost: number;
  operation: string;
  provider: string;
  projectId?: string;
  note: string;
}): { ok: true; tx: CreditTransaction; balance: number } | { ok: false; error: string; balance: number } {
  const account = ensureAccount(params.uid, params.email);
  const now = new Date().toISOString();

  if (isUnlimitedFreeEmail(params.email || account.email)) {
    const tx: CreditTransaction = {
      id: uuidv4(),
      userId: params.uid,
      operation: params.operation,
      projectId: params.projectId,
      provider: params.provider,
      estimatedCredits: 0,
      actualCredits: 0,
      delta: 0,
      status: 'settled',
      note: `${params.note} (Free Forever Account)`,
      createdAt: now,
    };
    state.creditTransactions.unshift(tx);
    persistState();
    return { ok: true, tx, balance: account.creditsBalance };
  }

  if (account.status === 'suspended') {
    return { ok: false, error: 'Account is suspended. Contact support.', balance: account.creditsBalance };
  }
  if (account.creditsBalance < params.cost) {
    return {
      ok: false,
      error: `Insufficient AI credits. Required: ${params.cost}, available: ${account.creditsBalance}.`,
      balance: account.creditsBalance,
    };
  }
  account.creditsBalance -= params.cost;
  account.updatedAt = now;

  const tx: CreditTransaction = {
    id: uuidv4(),
    userId: params.uid,
    operation: params.operation,
    projectId: params.projectId,
    provider: params.provider,
    estimatedCredits: params.cost,
    actualCredits: params.cost,
    delta: -params.cost,
    status: 'reserved',
    note: params.note,
    createdAt: now,
  };
  state.creditTransactions.unshift(tx);
  persistState();
  return { ok: true, tx, balance: account.creditsBalance };
}

export function settleCreditTx(txId: string, actualCredits?: number): void {
  const tx = state.creditTransactions.find((t) => t.id === txId);
  if (!tx || tx.status !== 'reserved') return;
  tx.status = 'settled';
  if (typeof actualCredits === 'number' && actualCredits < tx.estimatedCredits) {
    const diff = tx.estimatedCredits - actualCredits;
    const account = state.accounts[tx.userId];
    if (account) {
      account.creditsBalance += diff;
      account.updatedAt = new Date().toISOString();
    }
    tx.actualCredits = actualCredits;
    tx.delta = -actualCredits;
  }
  persistState();
}

export function refundCreditTx(txId: string, reason: string): number {
  const tx = state.creditTransactions.find((t) => t.id === txId);
  if (!tx || tx.status === 'refunded') return 0;
  const refundAmount = Math.abs(tx.delta);
  tx.status = 'refunded';
  tx.note = `${tx.note} — Refunded: ${reason}`;
  const account = state.accounts[tx.userId];
  if (account) {
    account.creditsBalance += refundAmount;
    account.updatedAt = new Date().toISOString();
  }
  state.creditTransactions.unshift({
    id: uuidv4(),
    userId: tx.userId,
    operation: `${tx.operation}_refund`,
    projectId: tx.projectId,
    provider: tx.provider,
    estimatedCredits: 0,
    actualCredits: 0,
    delta: refundAmount,
    status: 'refunded',
    note: `Automatic refund: ${reason}`,
    createdAt: new Date().toISOString(),
  });
  persistState();
  return refundAmount;
}

export function incrementAccountCounter(uid: string, kind: 'video' | 'image'): void {
  const acc = state.accounts[uid];
  if (!acc) return;
  if (kind === 'video') acc.totalVideos += 1;
  if (kind === 'image') acc.totalImages += 1;
  acc.updatedAt = new Date().toISOString();
  persistState();
}

export function saveVideoJob(job: VideoJobRecord): void {
  state.videoJobs[job.jobId] = job;
  persistState();
}

export function getVideoJob(jobId: string): VideoJobRecord | undefined {
  return state.videoJobs[jobId];
}

export function listUserVideoJobs(uid: string): VideoJobRecord[] {
  return Object.values(state.videoJobs)
    .filter((j) => j.userId === uid)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function listAllVideoJobs(): VideoJobRecord[] {
  return Object.values(state.videoJobs).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function registerFile(meta: StoredFileMeta): void {
  state.files[meta.filename] = meta;
  persistState();
}

export function getFileMeta(filename: string): StoredFileMeta | undefined {
  return state.files[filename];
}

export function getUserStorageBytes(uid: string): number {
  return Object.values(state.files)
    .filter((f) => f.userId === uid)
    .reduce((sum, f) => sum + f.bytes, 0);
}

export function listUserTransactions(uid: string): CreditTransaction[] {
  return state.creditTransactions.filter((t) => t.userId === uid).slice(0, 100);
}

export function listUserInvoices(uid: string): InvoiceRecord[] {
  return state.invoices.filter((i) => i.userId === uid).slice(0, 50);
}

export function applyBillingWebhook(params: {
  webhookEventId: string;
  uid: string;
  email: string;
  plan?: PlanTier;
  billingCycle?: 'monthly' | 'annual';
  packId?: string;
  amountUsd: number;
}): { duplicate: boolean; account: AccountRecord; invoice?: InvoiceRecord } {
  const account = ensureAccount(params.uid, params.email);
  if (state.processedWebhookIds.includes(params.webhookEventId)) {
    return { duplicate: true, account };
  }
  state.processedWebhookIds.push(params.webhookEventId);
  const now = new Date().toISOString();

  let creditsGranted = 0;
  let planLabel: PlanTier = account.plan;

  if (params.plan && PLAN_CATALOG[params.plan]) {
    const planDef = PLAN_CATALOG[params.plan];
    account.plan = params.plan;
    account.billingCycle = params.billingCycle ?? 'monthly';
    creditsGranted = planDef.monthlyCredits;
    planLabel = params.plan;
  } else if (params.packId) {
    const pack = CREDIT_PACKS.find((p) => p.id === params.packId);
    if (pack) {
      creditsGranted = pack.credits;
    }
  }

  account.creditsBalance += creditsGranted;
  account.updatedAt = now;

  const invoice: InvoiceRecord = {
    id: `INV-${Date.now().toString(36).toUpperCase()}`,
    userId: params.uid,
    plan: planLabel,
    billingCycle: params.billingCycle ?? account.billingCycle,
    amountUsd: params.amountUsd,
    creditsGranted,
    status: 'paid',
    webhookEventId: params.webhookEventId,
    createdAt: now,
  };
  state.invoices.unshift(invoice);
  state.creditTransactions.unshift({
    id: uuidv4(),
    userId: params.uid,
    operation: params.packId ? `credit_pack_${params.packId}` : `subscription_${planLabel}`,
    provider: 'billing_webhook',
    estimatedCredits: creditsGranted,
    actualCredits: creditsGranted,
    delta: creditsGranted,
    status: 'purchased',
    note: `Verified billing settlement (${invoice.id})`,
    createdAt: now,
  });
  persistState();
  return { duplicate: false, account, invoice };
}

export function refundInvoice(invoiceId: string, actorUid: string, actorEmail: string): InvoiceRecord | null {
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv || inv.status === 'refunded') return null;
  inv.status = 'refunded';
  const acc = state.accounts[inv.userId];
  if (acc) {
    acc.creditsBalance = Math.max(0, acc.creditsBalance - inv.creditsGranted);
    acc.updatedAt = new Date().toISOString();
  }
  addAuditLog(actorUid, actorEmail, 'refund_invoice', invoiceId, `Refunded $${inv.amountUsd} and clawed back ${inv.creditsGranted} credits`);
  persistState();
  return inv;
}

export function addAuditLog(actorUid: string, actorEmail: string, action: string, target: string, details: string): void {
  state.auditLogs.unshift({
    id: uuidv4(),
    actorUid,
    actorEmail,
    action,
    target,
    details,
    createdAt: new Date().toISOString(),
  });
  if (state.auditLogs.length > 300) {
    state.auditLogs = state.auditLogs.slice(0, 300);
  }
  persistState();
}

export function adminAdjustUser(
  actorUid: string,
  actorEmail: string,
  targetUid: string,
  updates: { creditsDelta?: number; plan?: PlanTier; status?: 'active' | 'suspended' }
): AccountRecord | null {
  const acc = state.accounts[targetUid];
  if (!acc) return null;
  const now = new Date().toISOString();
  if (typeof updates.creditsDelta === 'number' && updates.creditsDelta !== 0) {
    acc.creditsBalance = Math.max(0, acc.creditsBalance + updates.creditsDelta);
    state.creditTransactions.unshift({
      id: uuidv4(),
      userId: targetUid,
      operation: 'admin_adjustment',
      provider: 'admin_console',
      estimatedCredits: Math.abs(updates.creditsDelta),
      actualCredits: Math.abs(updates.creditsDelta),
      delta: updates.creditsDelta,
      status: 'admin_adjustment',
      note: `Admin adjustment by ${actorEmail}`,
      createdAt: now,
    });
  }
  if (updates.plan && PLAN_CATALOG[updates.plan]) {
    acc.plan = updates.plan;
  }
  if (updates.status) {
    acc.status = updates.status;
  }
  acc.updatedAt = now;
  addAuditLog(actorUid, actorEmail, 'adjust_user', targetUid, JSON.stringify(updates));
  persistState();
  return acc;
}

export function getProviderSettings(): ProviderSettings {
  return state.providerSettings;
}

export function updateProviderSettings(actorUid: string, actorEmail: string, patch: Partial<ProviderSettings>): ProviderSettings {
  state.providerSettings = { ...state.providerSettings, ...patch };
  addAuditLog(actorUid, actorEmail, 'update_provider_settings', 'system', JSON.stringify(patch));
  persistState();
  return state.providerSettings;
}

export function getAdminOverview() {
  const accounts = Object.values(state.accounts);
  const jobs = Object.values(state.videoJobs);
  const totalRevenueUsd = state.invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.amountUsd, 0);
  const totalStorageBytes = Object.values(state.files).reduce((sum, f) => sum + f.bytes, 0);
  return {
    accounts,
    jobs: jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100),
    invoices: state.invoices.slice(0, 100),
    auditLogs: state.auditLogs.slice(0, 100),
    providerSettings: state.providerSettings,
    metrics: {
      totalUsers: accounts.length,
      totalJobs: jobs.length,
      completedJobs: jobs.filter((j) => j.phase === 'completed').length,
      failedJobs: jobs.filter((j) => j.phase === 'failed').length,
      activeJobs: jobs.filter((j) => !['completed', 'failed'].includes(j.phase)).length,
      totalRevenueUsd,
      totalStorageMb: Math.round((totalStorageBytes / (1024 * 1024)) * 100) / 100,
    },
  };
}
