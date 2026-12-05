import 'dotenv/config';
import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { AuthRequest, requireAdmin, requireAuth } from './src/server/authMiddleware.ts';
import { ADMIN_EMAIL } from './src/server/firebaseAdmin.ts';
import {
  AUDIO_DIR,
  CREDIT_PACKS,
  MEDIA_DIR,
  PLAN_CATALOG,
  PlanTier,
  UPLOADS_DIR,
  VIDEOS_DIR,
  VideoJobRecord,
  adminAdjustUser,
  applyBillingWebhook,
  calculateCreditCost,
  ensureAccount,
  getAdminOverview,
  getProviderSettings,
  getUserStorageBytes,
  getVideoJob,
  incrementAccountCounter,
  isUnlimitedFreeEmail,
  listUserInvoices,
  listUserTransactions,
  listUserVideoJobs,
  refundCreditTx,
  refundInvoice,
  registerFile,
  reserveCredits,
  saveVideoJob,
  settleCreditTx,
  updateProviderSettings,
} from './src/server/store.ts';
import {
  analyzeProductPhoto,
  formatGeminiError,
  generateAdImage,
  generateAdScript,
  generateMarketingCopy,
  generateMusicTrack,
  generateVoiceoverAudio,
  isGeminiConfigured,
} from './src/server/ai.ts';
import { reRenderEditedTimeline, runVideoProductionPipeline } from './src/server/videoPipeline.ts';
import { createEnterpriseRouter } from './src/server/enterpriseRoutes.ts';
import { getEnterpriseState } from './src/server/enterpriseStore.ts';
import { ensureSubscriberRecord } from './src/server/emailService.ts';

const execFileAsync = promisify(execFile);

const app = express();

function resolvePort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    if (args[i].startsWith('--port=')) {
      const parsed = Number(args[i].slice('--port='.length));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  if (process.env.NODE_ENV !== 'production') {
    const envPort = Number(process.env.PORT);
    // Cloud Run containers often set PORT=8080 (bound by nginx); dev proxy always expects port 3000.
    if (Number.isFinite(envPort) && envPort > 0 && envPort !== 8080) {
      return envPort;
    }
    return 3000;
  }
  return Number(process.env.PORT) || 3000;
}

const PORT = resolvePort();

app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// File upload handler with strict MIME allowlist and size limit (25MB)
const ALLOWED_UPLOAD_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'audio/mp3',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
      cb(null, `up_${uuidv4()}${ext}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_UPLOAD_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file format: ${file.mimetype}`));
    }
  },
});

// Health & Provider status (non-sensitive booleans only)
app.get('/api/health', async (_req: Request, res: Response) => {
  let ffmpegReady = false;
  try {
    await execFileAsync('ffmpeg', ['-version']);
    ffmpegReady = true;
  } catch {
    ffmpegReady = false;
  }
  res.json({
    ok: true,
    geminiConfigured: isGeminiConfigured(),
    ffmpegReady,
    paymentConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    timestamp: new Date().toISOString(),
  });
});

// Public plan catalog
app.get('/api/billing/catalog', (_req: Request, res: Response) => {
  res.json({
    plans: PLAN_CATALOG,
    creditPacks: CREDIT_PACKS,
  });
});

// Authenticated user account & credit ledger
app.get('/api/billing/me', requireAuth, (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const estate = getEnterpriseState();
  if (estate.bannedUids[uid]) {
    res.status(403).json({ error: `Account suspended/banned: ${estate.bannedUids[uid].reason}` });
    return;
  }
  const account = ensureAccount(uid, email, req.user!.name);
  const storageBytes = getUserStorageBytes(uid);
  const subscriber = email
    ? ensureSubscriberRecord({
        userId: uid,
        email,
        name: req.user!.name || account.displayName,
        emailVerified: req.user!.email_verified === true,
      })
    : null;
  res.json({
    account,
    unlimitedFree: isUnlimitedFreeEmail(email),
    isAdmin: false,
    storageMb: Math.round((storageBytes / (1024 * 1024)) * 100) / 100,
    transactions: listUserTransactions(uid),
    invoices: listUserInvoices(uid),
    providerSettings: getProviderSettings(),
    geminiConfigured: isGeminiConfigured(),
    emailVerified: Boolean(subscriber?.emailVerified || req.user!.email_verified),
    consentedMarketing: Boolean(subscriber?.consentedMarketing && !subscriber?.unsubscribed),
    etbExchangeRate: estate.systemConfig.etbExchangeRate,
  });
});

// Backend credit estimator
app.post('/api/billing/estimate', requireAuth, (req: AuthRequest, res: Response) => {
  const cost = calculateCreditCost(req.body ?? {});
  res.json({ estimatedCredits: cost });
});

// Authenticated checkout / plan upgrade or credit pack purchase
app.post('/api/billing/checkout', requireAuth, (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const { plan, billingCycle, packId, idempotencyKey } = req.body ?? {};

  let amountUsd = 0;
  if (plan && PLAN_CATALOG[plan as PlanTier]) {
    const def = PLAN_CATALOG[plan as PlanTier];
    amountUsd = billingCycle === 'annual' ? def.annualUsd : def.monthlyUsd;
  } else if (packId) {
    const pack = CREDIT_PACKS.find((p) => p.id === packId);
    if (!pack) {
      res.status(400).json({ error: 'Invalid credit pack selected.' });
      return;
    }
    amountUsd = pack.priceUsd;
  } else {
    res.status(400).json({ error: 'Specify a valid subscription plan or credit pack.' });
    return;
  }

  const webhookEventId =
    typeof idempotencyKey === 'string' && idempotencyKey.length > 0
      ? idempotencyKey
      : `chk_${uuidv4()}`;

  const result = applyBillingWebhook({
    webhookEventId,
    uid,
    email,
    plan: plan as PlanTier | undefined,
    billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
    packId,
    amountUsd,
  });

  res.json({
    duplicate: result.duplicate,
    account: result.account,
    invoice: result.invoice,
  });
});

// Verified payment webhook endpoint (supports HMAC signature verification)
app.post('/api/billing/webhook', (req: Request, res: Response) => {
  const secret = process.env.BILLING_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET;
  if (secret) {
    const signature = String(req.headers['x-webhook-signature'] || '');
    const expected = crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body))
      .digest('hex');
    if (!signature || signature !== expected) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }
  } else {
    res.status(503).json({
      error: 'External payment webhook secret is not configured on the server.',
    });
    return;
  }

  const { eventId, uid, email, plan, billingCycle, packId, amountUsd } = req.body ?? {};
  if (!eventId || !uid) {
    res.status(400).json({ error: 'Missing eventId or uid.' });
    return;
  }
  const result = applyBillingWebhook({
    webhookEventId: String(eventId),
    uid: String(uid),
    email: String(email || ''),
    plan,
    billingCycle,
    packId,
    amountUsd: Number(amountUsd || 0),
  });
  res.json({ ok: true, duplicate: result.duplicate, invoice: result.invoice });
});

// Upload user media (product photo, brand logo, reference video/audio)
app.post(
  '/api/uploads',
  requireAuth,
  upload.single('file'),
  (req: AuthRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }
    const uid = req.user!.uid;
    const url = `/api/files/uploads/${req.file.filename}`;
    registerFile({
      id: uuidv4(),
      userId: uid,
      filename: req.file.filename,
      subdir: 'uploads',
      mimeType: req.file.mimetype,
      bytes: req.file.size,
      url,
      createdAt: new Date().toISOString(),
    });
    res.json({
      filename: req.file.filename,
      mimeType: req.file.mimetype,
      bytes: req.file.size,
      url,
    });
  }
);

// Generate advertising script (15s-180s)
app.post('/api/ai/script', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const cost = calculateCreditCost({ operation: 'script' });
  const reservation = reserveCredits({
    uid,
    email,
    cost,
    operation: 'script_generation',
    provider: 'gemini-4-hydrogen',
    note: `Ad script (${req.body?.durationSeconds || 60}s): ${req.body?.title || 'Untitled'}`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  try {
    const b = req.body ?? {};
    const script = await generateAdScript({
      title: String(b.title || 'Commercial Campaign'),
      businessName: String(b.businessName || 'Brand'),
      productName: String(b.productName || 'Featured Product'),
      productDescription: String(b.productDescription || b.productName || ''),
      objective: String(b.objective || 'Conversions & Brand Awareness'),
      targetAudience: String(b.targetAudience || 'Modern consumers'),
      country: String(b.country || 'United States'),
      language: String(b.language || 'English'),
      durationSeconds: Number(b.durationSeconds || 60),
      style: String(b.style || 'Cinematic commercial'),
      creationMethod: String(b.creationMethod || 'Text-to-video'),
      mainMessage: String(b.mainMessage || 'Discover the difference.'),
      callToAction: String(b.callToAction || 'Visit us today'),
      website: b.website ? String(b.website) : undefined,
      userScript: b.userScript ? String(b.userScript) : undefined,
      brandColors: b.brandColors ? String(b.brandColors) : undefined,
    });
    settleCreditTx(reservation.tx.id);
    res.json({ script, creditsRemaining: ensureAccount(uid, email).creditsBalance });
  } catch (err) {
    refundCreditTx(reservation.tx.id, 'Script generation error');
    res.status(500).json({ error: formatGeminiError(err) });
  }
});

// Generate advertising image(s)
app.post('/api/ai/image', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const b = req.body ?? {};
  const variations = Math.max(1, Math.min(4, Number(b.variations || 1)));
  const imageSize = b.imageSize === '4K' || b.imageSize === '2K' ? b.imageSize : '1K';
  const cost = calculateCreditCost({ operation: 'image', variations, imageSize });

  const reservation = reserveCredits({
    uid,
    email,
    cost,
    operation: 'image_generation',
    provider: imageSize === '1K' ? 'gemini-3.1-flash-lite-image' : 'gemini-nano-banana-2.1',
    note: `${variations}x Ad image (${b.aspectRatio || '1:1'}, ${imageSize})`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  try {
    let refBase64: string | undefined;
    let refMime: string | undefined;
    if (typeof b.referenceImageDataUrl === 'string' && b.referenceImageDataUrl.startsWith('data:')) {
      const m = b.referenceImageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (m) {
        refMime = m[1];
        refBase64 = m[2];
      }
    } else if (typeof b.referenceUploadUrl === 'string') {
      const match = b.referenceUploadUrl.match(/^\/api\/files\/uploads\/([a-zA-Z0-9_.\-]+)$/);
      if (match) {
        const resolved = path.resolve(UPLOADS_DIR, match[1]);
        if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
          refBase64 = fs.readFileSync(resolved).toString('base64');
          refMime = resolved.endsWith('.png') ? 'image/png' : 'image/jpeg';
        }
      }
    }

    const images = await Promise.all(
      Array.from({ length: variations }, (_, i) =>
        generateAdImage({
          userId: uid,
          prompt:
            variations > 1
              ? `${String(b.prompt || '')} (Creative variation ${i + 1}, distinct framing and lighting angle)`
              : String(b.prompt || ''),
          aspectRatio: String(b.aspectRatio || '1:1'),
          imageSize,
          referenceImageBase64: refBase64,
          referenceMimeType: refMime,
          brandColors: b.brandColors ? String(b.brandColors) : undefined,
        })
      )
    );
    for (let i = 0; i < images.length; i++) {
      incrementAccountCounter(uid, 'image');
    }

    settleCreditTx(reservation.tx.id);
    res.json({ images, creditsRemaining: ensureAccount(uid, email).creditsBalance });
  } catch (err) {
    refundCreditTx(reservation.tx.id, 'Image generation error');
    res.status(500).json({ error: formatGeminiError(err) });
  }
});

// Analyze uploaded product photo + optionally generate studio ad visual
app.post('/api/ai/product-analyze', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const b = req.body ?? {};
  const generateVisual = Boolean(b.generateVisual);
  const cost =
    calculateCreditCost({ operation: 'product_analysis' }) +
    (generateVisual ? calculateCreditCost({ operation: 'image', variations: 1, imageSize: '1K' }) : 0);

  const reservation = reserveCredits({
    uid,
    email,
    cost,
    operation: 'product_ad_studio',
    provider: 'gemini-4-hydrogen',
    note: `Product ad analysis: ${b.productName || 'Uploaded product'}`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  try {
    let imgBase64 = '';
    let imgMime = 'image/jpeg';

    if (typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:')) {
      const m = b.imageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (m) {
        imgMime = m[1];
        imgBase64 = m[2];
      }
    } else if (typeof b.uploadUrl === 'string') {
      const match = b.uploadUrl.match(/^\/api\/files\/uploads\/([a-zA-Z0-9_.\-]+)$/);
      if (match) {
        const resolved = path.resolve(UPLOADS_DIR, match[1]);
        if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
          imgBase64 = fs.readFileSync(resolved).toString('base64');
          imgMime = resolved.endsWith('.png') ? 'image/png' : 'image/jpeg';
        }
      }
    }

    if (!imgBase64) {
      refundCreditTx(reservation.tx.id, 'Missing product image');
      res.status(400).json({ error: 'Please upload a valid product image first.' });
      return;
    }

    const analysis = await analyzeProductPhoto({
      imageBase64: imgBase64,
      mimeType: imgMime,
      productName: b.productName ? String(b.productName) : undefined,
      targetAudience: b.targetAudience ? String(b.targetAudience) : undefined,
    });

    let generatedImage = null;
    if (generateVisual) {
      generatedImage = await generateAdImage({
        userId: uid,
        prompt: `${analysis.adImagePrompt}. Preserve the uploaded product identity accurately in a luxury commercial setting.`,
        aspectRatio: String(b.aspectRatio || '4:5'),
        imageSize: '1K',
        referenceImageBase64: imgBase64,
        referenceMimeType: imgMime,
        brandColors: b.brandColors ? String(b.brandColors) : undefined,
      });
      incrementAccountCounter(uid, 'image');
    }

    settleCreditTx(reservation.tx.id);
    res.json({
      analysis,
      generatedImage,
      creditsRemaining: ensureAccount(uid, email).creditsBalance,
    });
  } catch (err) {
    refundCreditTx(reservation.tx.id, 'Product analysis error');
    res.status(500).json({ error: formatGeminiError(err) });
  }
});

// Generate Voiceover WAV
app.post('/api/ai/voiceover', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const b = req.body ?? {};
  const text = String(b.text || '').trim();
  if (!text) {
    res.status(400).json({ error: 'Voiceover script text is required.' });
    return;
  }

  const cost = calculateCreditCost({ operation: 'voiceover' });
  const reservation = reserveCredits({
    uid,
    email,
    cost,
    operation: 'voiceover_tts',
    provider: 'gemini-3.8-flash-lite-tts',
    note: `Voiceover (${b.voiceName || 'Kore'}, ${b.style || 'Commercial'})`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  try {
    const audio = await generateVoiceoverAudio({
      userId: uid,
      text,
      voiceName: String(b.voiceName || 'Kore'),
      style: String(b.style || 'Professional commercial voiceover'),
    });
    settleCreditTx(reservation.tx.id);
    res.json({ audio, creditsRemaining: ensureAccount(uid, email).creditsBalance });
  } catch (err) {
    refundCreditTx(reservation.tx.id, 'Voiceover TTS error');
    res.status(500).json({ error: formatGeminiError(err) });
  }
});

// Generate Music Track via Lyria
app.post('/api/ai/music', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const b = req.body ?? {};
  const prompt = String(b.prompt || '').trim();
  if (!prompt) {
    res.status(400).json({ error: 'Music description prompt is required.' });
    return;
  }

  const fullLength = Boolean(b.fullLength);
  const cost = calculateCreditCost({ operation: 'music', fullLengthMusic: fullLength });
  const reservation = reserveCredits({
    uid,
    email,
    cost,
    operation: 'music_generation',
    provider: fullLength ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview',
    note: `Music track: ${prompt.slice(0, 60)}`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  try {
    const track = await generateMusicTrack({ userId: uid, prompt, fullLength });
    settleCreditTx(reservation.tx.id);
    res.json({ track, creditsRemaining: ensureAccount(uid, email).creditsBalance });
  } catch (err) {
    refundCreditTx(reservation.tx.id, 'Music generation error');
    res.status(500).json({ error: formatGeminiError(err) });
  }
});

// Generate Marketing Copy / Social Ads / Logo Art Direction
app.post('/api/ai/marketing', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const b = req.body ?? {};
  const mode = b.mode === 'social' || b.mode === 'logo_concepts' ? b.mode : 'assistant';

  const cost = calculateCreditCost({ operation: 'marketing' });
  const reservation = reserveCredits({
    uid,
    email,
    cost,
    operation: `marketing_${mode}`,
    provider: 'gemini-4-hydrogen',
    note: `Marketing ${mode}: ${String(b.prompt || '').slice(0, 60)}`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  try {
    const result = await generateMarketingCopy({
      mode,
      prompt: String(b.prompt || ''),
      platform: b.platform ? String(b.platform) : undefined,
      businessName: b.businessName ? String(b.businessName) : undefined,
      tone: b.tone ? String(b.tone) : undefined,
    });
    settleCreditTx(reservation.tx.id);
    res.json({ result, creditsRemaining: ensureAccount(uid, email).creditsBalance });
  } catch (err) {
    refundCreditTx(reservation.tx.id, 'Marketing generation error');
    res.status(500).json({ error: formatGeminiError(err) });
  }
});

// Start 60-180s AI Video Production Job
app.post('/api/videos/generate', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const b = req.body ?? {};

  const durationSeconds = Math.round(Number(b.durationSeconds || 60));
  if (durationSeconds < 60 || durationSeconds > 180) {
    res.status(400).json({
      error: 'Video duration must be between 60 seconds (1 minute) and 180 seconds (3 minutes).',
    });
    return;
  }

  const aspectRatio = b.aspectRatio === '9:16' || b.aspectRatio === '1:1' ? b.aspectRatio : '16:9';
  const resolution = b.resolution === '1080p' ? '1080p' : '720p';
  const engineMode = b.engineMode === 'omni_video' ? 'omni_video' : 'studio_cinema';

  const cost = calculateCreditCost({
    operation: 'video',
    durationSeconds,
    resolution,
    engineMode,
  });

  const jobId = `job_${uuidv4().slice(0, 12)}`;
  const reservation = reserveCredits({
    uid,
    email,
    cost,
    operation: 'video_production',
    projectId: b.projectId ? String(b.projectId) : jobId,
    provider: engineMode === 'omni_video' ? 'gemini-omni-1.2-flash+ffmpeg' : 'gemini-studio+ffmpeg',
    note: `${durationSeconds}s ${aspectRatio} Commercial Video: ${b.title || 'Untitled'}`,
  });

  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  let productBase64: string | undefined;
  let productMime: string | undefined;
  if (typeof b.productImageDataUrl === 'string' && b.productImageDataUrl.startsWith('data:')) {
    const m = b.productImageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (m) {
      productMime = m[1];
      productBase64 = m[2];
    }
  } else if (typeof b.productUploadUrl === 'string') {
    const match = b.productUploadUrl.match(/^\/api\/files\/uploads\/([a-zA-Z0-9_.\-]+)$/);
    if (match) {
      const resolved = path.resolve(UPLOADS_DIR, match[1]);
      if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
        productBase64 = fs.readFileSync(resolved).toString('base64');
        productMime = resolved.endsWith('.png') ? 'image/png' : 'image/jpeg';
      }
    }
  }

  const now = new Date().toISOString();
  const job: VideoJobRecord = {
    jobId,
    userId: uid,
    projectId: b.projectId ? String(b.projectId) : undefined,
    title: String(b.title || 'Commercial Video Campaign'),
    businessName: String(b.businessName || 'Brand'),
    productName: String(b.productName || 'Product'),
    style: String(b.style || 'Cinematic commercial'),
    creationMethod: String(b.creationMethod || 'Text-to-video'),
    engineMode,
    aspectRatio,
    resolution,
    targetDurationSeconds: durationSeconds,
    phase: 'queued',
    progress: 4,
    statusMessage: 'Queued for multi-scene AI production...',
    scenes: [],
    voiceName: String(b.voiceName || 'Kore'),
    voiceStyle: String(b.voiceStyle || 'Professional commercial narrator'),
    musicMode: b.musicMode === 'lyria' || b.musicMode === 'none' ? b.musicMode : 'ambient_bed',
    estimatedCredits: cost,
    actualCredits: cost,
    transactionId: reservation.tx.id,
    cancelled: false,
    brandKit: b.brandKit && typeof b.brandKit === 'object' ? b.brandKit : undefined,
    brief: {
      productDescription: String(b.productDescription || ''),
      objective: String(b.objective || ''),
      targetAudience: String(b.targetAudience || ''),
      country: String(b.country || 'United States'),
      language: String(b.language || 'English'),
      mainMessage: String(b.mainMessage || ''),
      callToAction: String(b.callToAction || 'Learn More'),
      website: String(b.website || ''),
      userScript: String(b.userScript || ''),
    },
    createdAt: now,
    updatedAt: now,
  };

  saveVideoJob(job);

  // Launch asynchronous background production pipeline
  void runVideoProductionPipeline(jobId, {
    productImageBase64: productBase64,
    productImageMimeType: productMime,
  });

  res.status(202).json({
    job,
    creditsRemaining: reservation.balance,
  });
});

app.get('/api/videos/jobs', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ jobs: listUserVideoJobs(req.user!.uid) });
});

app.get('/api/videos/jobs/:jobId', requireAuth, (req: AuthRequest, res: Response) => {
  const job = getVideoJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Video job not found.' });
    return;
  }
  const isAdmin = req.user!.email === ADMIN_EMAIL && req.user!.email_verified === true;
  if (job.userId !== req.user!.uid && !isAdmin) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json({ job });
});

app.post('/api/videos/jobs/:jobId/cancel', requireAuth, (req: AuthRequest, res: Response) => {
  const job = getVideoJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Video job not found.' });
    return;
  }
  if (job.userId !== req.user!.uid) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  if (job.phase === 'completed' || job.phase === 'failed') {
    res.status(400).json({ error: 'Completed or failed jobs cannot be cancelled.' });
    return;
  }
  job.cancelled = true;
  job.phase = 'failed';
  job.error = 'Cancelled by user';
  job.statusMessage = 'Cancelled by user. Credits refunded.';
  job.updatedAt = new Date().toISOString();
  if (job.transactionId) {
    refundCreditTx(job.transactionId, 'Cancelled by user');
  }
  saveVideoJob(job);
  res.json({ job });
});

app.post('/api/videos/jobs/:jobId/retry', requireAuth, (req: AuthRequest, res: Response) => {
  const old = getVideoJob(req.params.jobId);
  if (!old) {
    res.status(404).json({ error: 'Video job not found.' });
    return;
  }
  const isAdmin = req.user!.email === ADMIN_EMAIL && req.user!.email_verified === true;
  if (old.userId !== req.user!.uid && !isAdmin) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const acc = ensureAccount(old.userId, req.user!.email || '');
  const reservation = reserveCredits({
    uid: old.userId,
    email: acc.email,
    cost: old.estimatedCredits,
    operation: 'video_retry',
    projectId: old.projectId || old.jobId,
    provider: old.engineMode === 'omni_video' ? 'gemini-omni-1.2-flash+ffmpeg' : 'gemini-studio+ffmpeg',
    note: `Retry ${old.targetDurationSeconds}s video: ${old.title}`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  old.cancelled = false;
  old.error = undefined;
  old.phase = 'queued';
  old.progress = 5;
  old.transactionId = reservation.tx.id;
  old.statusMessage = 'Retrying multi-scene video production...';
  old.updatedAt = new Date().toISOString();
  saveVideoJob(old);

  void runVideoProductionPipeline(old.jobId);
  res.json({ job: old, creditsRemaining: reservation.balance });
});

app.post('/api/videos/jobs/:jobId/duplicate', requireAuth, (req: AuthRequest, res: Response) => {
  const src = getVideoJob(req.params.jobId);
  if (!src) {
    res.status(404).json({ error: 'Video job not found.' });
    return;
  }
  if (src.userId !== req.user!.uid) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const newJobId = `job_${uuidv4().slice(0, 12)}`;
  const now = new Date().toISOString();
  const copy: VideoJobRecord = {
    ...src,
    jobId: newJobId,
    title: `${src.title} (Copy)`,
    createdAt: now,
    updatedAt: now,
  };
  saveVideoJob(copy);
  res.json({ job: copy });
});

// Browser Video Editor Re-Render
app.post('/api/videos/jobs/:jobId/render-timeline', requireAuth, async (req: AuthRequest, res: Response) => {
  const job = getVideoJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Video job not found.' });
    return;
  }
  if (job.userId !== req.user!.uid) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const { scenes, musicVolume, voiceVolume } = req.body ?? {};
  if (!Array.isArray(scenes) || scenes.length === 0) {
    res.status(400).json({ error: 'Timeline must contain at least one scene.' });
    return;
  }

  const cost = calculateCreditCost({ operation: 'video_rerender' });
  const reservation = reserveCredits({
    uid: req.user!.uid,
    email: req.user!.email || '',
    cost,
    operation: 'video_timeline_rerender',
    projectId: job.projectId || job.jobId,
    provider: 'ffmpeg-editor',
    note: `Timeline re-render: ${job.title}`,
  });
  if (!reservation.ok) {
    res.status(402).json({ error: reservation.error, balance: reservation.balance });
    return;
  }

  try {
    const updated = await reRenderEditedTimeline({
      jobId: job.jobId,
      scenes,
      musicVolume: typeof musicVolume === 'number' ? musicVolume : undefined,
      voiceVolume: typeof voiceVolume === 'number' ? voiceVolume : undefined,
    });
    settleCreditTx(reservation.tx.id);
    res.json({
      job: updated,
      creditsRemaining: ensureAccount(req.user!.uid, req.user!.email || '').creditsBalance,
    });
  } catch (err) {
    refundCreditTx(reservation.tx.id, 'Timeline re-render error');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to render timeline.' });
  }
});

// Safe File Delivery & Download Endpoint (strict path traversal guard)
app.get('/api/files/:subdir/:filename', (req: Request, res: Response) => {
  const { subdir, filename } = req.params;
  const dirMap: Record<string, string> = {
    media: MEDIA_DIR,
    audio: AUDIO_DIR,
    videos: VIDEOS_DIR,
    uploads: UPLOADS_DIR,
  };
  const baseDir = dirMap[subdir];
  if (!baseDir || !/^[a-zA-Z0-9_.\-]+$/.test(filename)) {
    res.status(400).json({ error: 'Invalid file reference.' });
    return;
  }
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  if (req.query.download === '1') {
    res.download(resolved, filename);
    return;
  }
  res.sendFile(resolved);
});

// Admin Console Endpoints
app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthRequest, res: Response) => {
  res.json({
    ...getAdminOverview(),
    geminiConfigured: isGeminiConfigured(),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
  });
});

app.post('/api/admin/users/:uid/adjust', requireAuth, requireAdmin, (req: AuthRequest, res: Response) => {
  const { creditsDelta, plan, status } = req.body ?? {};
  const updated = adminAdjustUser(req.user!.uid, req.user!.email || '', req.params.uid, {
    creditsDelta: typeof creditsDelta === 'number' ? creditsDelta : undefined,
    plan,
    status,
  });
  if (!updated) {
    res.status(404).json({ error: 'User account not found.' });
    return;
  }
  res.json({ account: updated });
});

app.post('/api/admin/invoices/:invoiceId/refund', requireAuth, requireAdmin, (req: AuthRequest, res: Response) => {
  const inv = refundInvoice(req.params.invoiceId, req.user!.uid, req.user!.email || '');
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found or already refunded.' });
    return;
  }
  res.json({ invoice: inv });
});

app.post('/api/admin/settings', requireAuth, requireAdmin, (req: AuthRequest, res: Response) => {
  const settings = updateProviderSettings(req.user!.uid, req.user!.email || '', req.body ?? {});
  res.json({ providerSettings: settings });
});

app.post('/api/admin/jobs/:jobId/retry', requireAuth, requireAdmin, (req: AuthRequest, res: Response) => {
  const job = getVideoJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return;
  }
  job.cancelled = false;
  job.error = undefined;
  job.phase = 'queued';
  job.progress = 5;
  job.statusMessage = 'Admin initiated retry...';
  job.updatedAt = new Date().toISOString();
  saveVideoJob(job);
  void runVideoProductionPipeline(job.jobId);
  res.json({ job });
});

// Mount Enterprise Routes (Private Admin, Ads, SEO, Email, App Releases & PWA)
app.use('/api', createEnterpriseRouter());

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Advrt Verse AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Advrt Verse AI server:', err);
  process.exit(1);
});
