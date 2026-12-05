import crypto from 'crypto';
import express, { Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import os from 'os';
import path from 'path';
import QRCode from 'qrcode';
import { v4 as uuidv4 } from 'uuid';
import { AuthRequest, requireAuth } from './authMiddleware.ts';
import {
  ADMIN_PERMISSIONS_CHECKLIST_Placeholder,
} from './enterprisePermissionsHelper.ts';
import {
  AdminAuthRequest,
  AdminPermission,
  AdminRole,
  ROLE_DEFAULT_PERMISSIONS,
  clearFailedAdminAttempts,
  createAdminSession,
  generateTotpSecret,
  getActiveAdminSession,
  hashSecretScrypt,
  isAdminRateLimited,
  isAuthorizedSuperAdminEmail,
  recordFailedAdminAttempt,
  requireAdminPermission,
  revokeAdminSession,
  verifySecretScrypt,
  verifyTotpCode,
} from './adminAuth.ts';
import { formatGeminiError, isGeminiConfigured } from './ai.ts';
import {
  buildBrandedHtmlEmail,
  dispatchTransactionalEmail,
  ensureSubscriberRecord,
  getAppBaseUrl,
  getProviderConfigurationStatus,
  issueAndSendVerificationEmail,
  redeemVerificationToken,
  renderEmailPlaceholders,
  testSmtpConnection,
} from './emailService.ts';
import {
  AdCampaignRecord,
  AdPlacementId,
  AppPlatformId,
  AppReleaseRecord,
  PricingModel,
  RELEASES_DIR,
  appendEnterpriseAudit,
  calculateAdCampaignPrice,
  getAdminRoleForEmail,
  getEnterpriseState,
  getMemberEffectivePermissions,
  getRolesList,
  persistEnterprise,
  sweepScheduledAndExpiredAds,
  upsertAdminMember,
} from './enterpriseStore.ts';
import { runLiveTechnicalSeoAudit, runSeoAiTool } from './seoService.ts';
import {
  PlanTier,
  adminAdjustUser,
  calculateCreditCost,
  ensureAccount,
  getAdminOverview,
  getVideoJob,
  refundCreditTx,
  refundInvoice,
  reserveCredits,
  saveVideoJob,
  settleCreditTx,
  updateProviderSettings,
} from './store.ts';
import { runVideoProductionPipeline } from './videoPipeline.ts';

void ADMIN_PERMISSIONS_CHECKLIST_Placeholder;

const ALLOWED_INSTALLER_EXTS = new Set([
  '.apk',
  '.aab',
  '.exe',
  '.msi',
  '.msix',
  '.dmg',
  '.pkg',
  '.appimage',
  '.deb',
  '.rpm',
  '.zip',
]);

const releaseUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, RELEASES_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
      cb(null, `rel_${uuidv4()}${ext}`);
    },
  }),
  limits: { fileSize: 250 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_INSTALLER_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported installer format (${ext}). Allowed: apk, exe, msi, msix, dmg, pkg, appimage, deb, rpm, zip.`));
    }
  },
});

// Rate limiter for ad impression/click beacons
const beaconRateMap = new Map<string, number>();

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createEnterpriseRouter(): express.Router {
  const router = express.Router();

  // =========================================================================
  // 1. PRIVATE ADMIN PORTAL AUTHENTICATION (/api/private-admin/*)
  // =========================================================================
  router.get('/private-admin/status', requireAuth, (req: AuthRequest, res: Response) => {
    const email = (req.user?.email || '').toLowerCase();
    const verified = req.user?.email_verified === true;
    const member = getAdminRoleForEmail(email);
    const eligible = verified && Boolean(member?.active || isAuthorizedSuperAdminEmail(email));
    const state = getEnterpriseState();
    const passcodeConfiguredViaEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length >= 6);
    res.json({
      eligible,
      passcodeConfigured: passcodeConfiguredViaEnv || Boolean(state.adminPasscodeHash),
      totpEnabled: Boolean(member?.totpEnabled),
      role: eligible ? member?.role || 'SUPER_ADMIN' : null,
      sessionTimeoutMinutes: state.systemConfig.sessionTimeoutMinutes || 15,
    });
  });

  router.post('/private-admin/login', requireAuth, async (req: AuthRequest, res: Response) => {
    const email = (req.user?.email || '').toLowerCase();
    const verified = req.user?.email_verified === true;
    const ip = req.ip || 'unknown';
    const rateKey = `${ip}:${email}`;

    if (isAdminRateLimited(rateKey)) {
      appendEnterpriseAudit(email || ip, 'UNKNOWN', 'admin_login_blocked', 'private_admin', 'Too many failed admin login attempts');
      res.status(429).json({ error: 'Too many failed attempts. Administrative login locked for 15 minutes.' });
      return;
    }

    const state = getEnterpriseState();
    let member = getAdminRoleForEmail(email);
    if (!member && isAuthorizedSuperAdminEmail(email) && verified) {
      member = {
        email,
        displayName: req.user?.name || 'Primary Super Admin',
        role: 'SUPER_ADMIN',
        customPermissions: ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN,
        active: true,
        totpEnabled: false,
        totpSecret: generateTotpSecret(),
        createdAt: new Date().toISOString(),
      };
      upsertAdminMember(member);
    }

    if (!verified || !member || !member.active) {
      recordFailedAdminAttempt(rateKey);
      appendEnterpriseAudit(email || 'anonymous', 'UNAUTHORIZED', 'failed_admin_login', 'private_admin', `Unauthorized email login attempt from ${ip}`);
      res.status(403).json({ error: 'Access denied. Verified administrator identity required.' });
      return;
    }

    const passcode = String(req.body?.passcode || '').trim();
    const totpCode = String(req.body?.totpCode || '').trim();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    let passcodeValid = false;
    if (envPasscode && envPasscode.length >= 6) {
      if (passcode.length === envPasscode.length) {
        passcodeValid = crypto.timingSafeEqual(Buffer.from(passcode), Buffer.from(envPasscode));
      }
    } else if (state.adminPasscodeHash) {
      passcodeValid = verifySecretScrypt(passcode, state.adminPasscodeHash);
    } else if (member.role === 'SUPER_ADMIN') {
      // First-run Super Admin setup claim
      if (passcode.length < 8) {
        res.status(400).json({
          error: 'First-time admin setup: choose a strong Admin Passcode of at least 8 characters.',
        });
        return;
      }
      state.adminPasscodeHash = hashSecretScrypt(passcode);
      persistEnterprise();
      passcodeValid = true;
      appendEnterpriseAudit(email, member.role, 'first_run_passcode_claimed', 'private_admin', 'Super Admin claimed private portal passcode');
    }

    if (!passcodeValid) {
      const lock = recordFailedAdminAttempt(rateKey);
      appendEnterpriseAudit(email, member.role, 'failed_admin_passcode', 'private_admin', `Incorrect passcode from ${ip}`);
      res.status(401).json({
        error: lock.locked
          ? 'Too many failed passcode attempts. Login temporarily locked.'
          : 'Invalid administrator passcode.',
      });
      return;
    }

    clearFailedAdminAttempts(rateKey);
    if (!member.totpSecret) {
      member.totpSecret = generateTotpSecret();
      upsertAdminMember(member);
    }

    const require2FA = state.systemConfig.requireAdmin2FA !== false;
    let twoFactorVerified = !require2FA;
    if (require2FA && member.totpEnabled && totpCode) {
      if (!verifyTotpCode(member.totpSecret, totpCode)) {
        appendEnterpriseAudit(email, member.role, 'failed_admin_2fa', 'private_admin', 'Invalid TOTP verification code');
        res.status(401).json({ error: 'Invalid 6-digit 2FA authenticator code.' });
        return;
      }
      twoFactorVerified = true;
      member.lastLoginAt = new Date().toISOString();
      upsertAdminMember(member);
    } else if (!require2FA) {
      member.lastLoginAt = new Date().toISOString();
      upsertAdminMember(member);
    }

    const permissions = getMemberEffectivePermissions(member);
    const session = createAdminSession({
      email,
      uid: req.user!.uid,
      role: member.role,
      permissions,
      twoFactorVerified,
    });

    if (twoFactorVerified) {
      appendEnterpriseAudit(email, member.role, 'admin_login_success', 'private_admin', `Admin session opened from ${ip}`);
    }

    let totpQrDataUrl: string | undefined;
    let totpManualSecret: string | undefined;
    if (!twoFactorVerified && !member.totpEnabled) {
      const otpauthUri = `otpauth://totp/AdvrtVerseAI:${encodeURIComponent(email)}?secret=${member.totpSecret}&issuer=AdvrtVerseAI`;
      totpQrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
      totpManualSecret = member.totpSecret;
    }

    res.json({
      sessionToken: session.token,
      role: member.role,
      permissions,
      twoFactorVerified,
      totpNeedsEnrollment: !member.totpEnabled && require2FA,
      totpQrDataUrl,
      totpManualSecret,
    });
  });

  router.post('/private-admin/verify-2fa', requireAuth, (req: AuthRequest, res: Response) => {
    const token = String(req.headers['x-admin-session'] || '').trim();
    const session = getActiveAdminSession(token);
    const email = (req.user?.email || '').toLowerCase();
    if (!session || session.email.toLowerCase() !== email) {
      res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
      return;
    }
    const member = getAdminRoleForEmail(email);
    if (!member || !member.active || !member.totpSecret) {
      res.status(403).json({ error: 'Administrator 2FA record not found.' });
      return;
    }
    const code = String(req.body?.code || '').trim();
    if (!verifyTotpCode(member.totpSecret, code)) {
      appendEnterpriseAudit(email, member.role, 'failed_admin_2fa', 'private_admin', 'Invalid TOTP verification attempt');
      res.status(401).json({ error: 'Invalid 6-digit authenticator code. Ensure your device clock is accurate.' });
      return;
    }

    member.totpEnabled = true;
    member.lastLoginAt = new Date().toISOString();
    upsertAdminMember(member);
    session.twoFactorVerified = true;
    appendEnterpriseAudit(email, member.role, 'admin_2fa_verified', 'private_admin', '2FA verified and session unlocked');

    res.json({
      ok: true,
      role: member.role,
      permissions: session.permissions,
      twoFactorVerified: true,
    });
  });

  router.post('/private-admin/logout', requireAuth, (req: AuthRequest, res: Response) => {
    const token = String(req.headers['x-admin-session'] || '').trim();
    if (token) revokeAdminSession(token);
    appendEnterpriseAudit(req.user?.email || 'admin', 'ADMIN', 'admin_logout', 'private_admin', 'Admin signed out');
    res.json({ ok: true });
  });

  // =========================================================================
  // 2. PROTECTED ADMIN OVERVIEW, USERS, ROLES, PROJECTS & REPORTS
  // =========================================================================
  router.get(
    '/private-admin/overview',
    requireAuth,
    requireAdminPermission('overview:read'),
    (req: AdminAuthRequest, res: Response) => {
      sweepScheduledAndExpiredAds();
      const core = getAdminOverview();
      const estate = getEnterpriseState();

      const campaigns = Object.values(estate.adCampaigns);
      const paidCampaigns = campaigns.filter((c) => c.paymentStatus === 'paid');
      const adRevenueUsd = paidCampaigns.reduce((sum, c) => sum + c.totalAmountUsd, 0);
      const pendingApprovals = campaigns.filter(
        (c) => c.status === 'Pending Approval' || c.paymentStatus === 'pending_verification'
      ).length;
      const totalImpressions = campaigns.reduce((sum, c) => sum + c.impressions, 0);
      const totalClicks = campaigns.reduce((sum, c) => sum + c.clicks, 0);

      const deliveredEmails = estate.emailLogs.filter((l) => l.status === 'delivered').length;
      const failedEmails = estate.emailLogs.filter((l) => l.status === 'failed' || l.status === 'bounced').length;
      const totalDownloads = Object.values(estate.downloadCounters).reduce((s, n) => s + n, 0);

      // Build daily time-series from real invoices, paid ad campaigns, and video jobs (last 7 days)
      const chartSeries: Array<{
        day: string;
        subscriptionUsd: number;
        adRevenueUsd: number;
        videoJobs: number;
      }> = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400_000);
        const key = d.toISOString().slice(0, 10);
        const subUsd = core.invoices
          .filter((inv) => inv.status === 'paid' && inv.createdAt.startsWith(key))
          .reduce((s, inv) => s + inv.amountUsd, 0);
        const adUsd = paidCampaigns
          .filter((c) => c.createdAt.startsWith(key))
          .reduce((s, c) => s + c.totalAmountUsd, 0);
        const jobsCount = core.jobs.filter((j) => j.createdAt.startsWith(key)).length;
        chartSeries.push({
          day: key.slice(5),
          subscriptionUsd: Math.round(subUsd * 100) / 100,
          adRevenueUsd: Math.round(adUsd * 100) / 100,
          videoJobs: jobsCount,
        });
      }

      const mem = process.memoryUsage();
      res.json({
        adminSession: {
          email: req.adminSession!.email,
          role: req.adminSession!.role,
          permissions: req.adminSession!.permissions,
        },
        ...core,
        metrics: {
          ...core.metrics,
          adRevenueUsd: Math.round(adRevenueUsd * 100) / 100,
          combinedRevenueUsd: Math.round((core.metrics.totalRevenueUsd + adRevenueUsd) * 100) / 100,
          activeAdCampaigns: campaigns.filter((c) => c.status === 'Active').length,
          pendingAdApprovals: pendingApprovals,
          totalAdImpressions: totalImpressions,
          totalAdClicks: totalClicks,
          seoProjectsCount: Object.keys(estate.seoProjects).length,
          emailSubscribersCount: Object.keys(estate.emailSubscribers).length,
          deliveredEmails,
          failedEmails,
          totalDownloads,
          serverUptimeSeconds: Math.round(process.uptime()),
          memoryUsedMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
          cpuCount: os.cpus().length,
        },
        bannedUids: estate.bannedUids,
        announcements: estate.announcements,
        systemConfig: estate.systemConfig,
        chartSeries,
        geminiConfigured: isGeminiConfigured(),
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        paypalConfigured: Boolean(process.env.PAYPAL_CLIENT_ID || true),
        emailProviderStatus: getProviderConfigurationStatus(),
      });
    }
  );

  router.post(
    '/private-admin/users/:uid/manage',
    requireAuth,
    requireAdminPermission('users:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const targetUid = req.params.uid;
      const { creditsDelta, plan, status, ban, reason } = req.body ?? {};
      const estate = getEnterpriseState();

      if (ban === true) {
        estate.bannedUids[targetUid] = {
          reason: String(reason || 'Banned by administrator'),
          bannedAt: new Date().toISOString(),
        };
        adminAdjustUser(req.user!.uid, req.user!.email || '', targetUid, { status: 'suspended' });
        persistEnterprise();
        appendEnterpriseAudit(
          req.adminSession!.email,
          req.adminSession!.role,
          'ban_user',
          targetUid,
          String(reason || 'Account permanently banned')
        );
        res.json({ ok: true, banned: true });
        return;
      }

      if (ban === false) {
        delete estate.bannedUids[targetUid];
        adminAdjustUser(req.user!.uid, req.user!.email || '', targetUid, { status: 'active' });
        persistEnterprise();
        appendEnterpriseAudit(
          req.adminSession!.email,
          req.adminSession!.role,
          'unban_user',
          targetUid,
          String(reason || 'Account unbanned')
        );
        res.json({ ok: true, banned: false });
        return;
      }

      const updated = adminAdjustUser(req.user!.uid, req.user!.email || '', targetUid, {
        creditsDelta: typeof creditsDelta === 'number' ? creditsDelta : undefined,
        plan: plan as PlanTier | undefined,
        status: status === 'active' || status === 'suspended' ? status : undefined,
      });

      if (!updated) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }

      appendEnterpriseAudit(
        req.adminSession!.email,
        req.adminSession!.role,
        'manage_user',
        targetUid,
        `${JSON.stringify({ creditsDelta, plan, status })}${reason ? ` | Reason: ${reason}` : ''}`
      );
      res.json({ ok: true, account: updated });
    }
  );

  router.post(
    '/private-admin/projects/:jobId/action',
    requireAuth,
    requireAdminPermission('projects:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const job = getVideoJob(req.params.jobId);
      if (!job) {
        res.status(404).json({ error: 'Video job not found.' });
        return;
      }
      const action = String(req.body?.action || '');
      if (action === 'retry') {
        job.cancelled = false;
        job.error = undefined;
        job.phase = 'queued';
        job.progress = 5;
        job.statusMessage = 'Admin initiated retry...';
        job.updatedAt = new Date().toISOString();
        saveVideoJob(job);
        void runVideoProductionPipeline(job.jobId);
      } else if (action === 'cancel') {
        job.cancelled = true;
        job.phase = 'failed';
        job.error = 'Suspended by administrator';
        job.statusMessage = 'Suspended by administrator';
        job.updatedAt = new Date().toISOString();
        saveVideoJob(job);
      }
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, `video_job_${action}`, job.jobId, job.title);
      res.json({ job });
    }
  );

  router.post(
    '/private-admin/invoices/:invoiceId/refund',
    requireAuth,
    requireAdminPermission('billing:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const inv = refundInvoice(req.params.invoiceId, req.user!.uid, req.adminSession!.email);
      if (!inv) {
        res.status(404).json({ error: 'Invoice not found or already refunded.' });
        return;
      }
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'refund_invoice', inv.id, `Refunded $${inv.amountUsd}`);
      res.json({ invoice: inv });
    }
  );

  router.post(
    '/private-admin/ai-settings',
    requireAuth,
    requireAdminPermission('ai:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const settings = updateProviderSettings(req.user!.uid, req.adminSession!.email, req.body ?? {});
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'update_ai_settings', 'system', JSON.stringify(req.body ?? {}));
      res.json({ providerSettings: settings });
    }
  );

  // Roles & Permissions Management (SUPER_ADMIN)
  router.get(
    '/private-admin/roles',
    requireAuth,
    requireAdminPermission('roles:manage'),
    (_req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const sanitizedMembers = Object.values(estate.adminMembers).map((m) => ({
        email: m.email,
        displayName: m.displayName,
        role: m.role,
        customPermissions: getMemberEffectivePermissions(m),
        active: m.active,
        totpEnabled: m.totpEnabled,
        createdAt: m.createdAt,
        lastLoginAt: m.lastLoginAt,
      }));
      res.json({
        roles: getRolesList(),
        roleDefaults: ROLE_DEFAULT_PERMISSIONS,
        members: sanitizedMembers,
      });
    }
  );

  router.post(
    '/private-admin/roles',
    requireAuth,
    requireAdminPermission('roles:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const displayName = String(req.body?.displayName || email.split('@')[0]).trim();
      const role = String(req.body?.role || 'SUPPORT_AGENT') as AdminRole;
      const active = req.body?.active !== false;
      const reset2fa = Boolean(req.body?.reset2fa);
      const customPermissions = Array.isArray(req.body?.customPermissions)
        ? (req.body.customPermissions as AdminPermission[])
        : ROLE_DEFAULT_PERMISSIONS[role];

      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Valid administrator email is required.' });
        return;
      }
      if (!ROLE_DEFAULT_PERMISSIONS[role]) {
        res.status(400).json({ error: 'Invalid admin role specified.' });
        return;
      }
      if (isAuthorizedSuperAdminEmail(email) && !active) {
        res.status(400).json({ error: 'Primary Super Admin cannot be deactivated.' });
        return;
      }

      const existing = getAdminRoleForEmail(email);
      upsertAdminMember({
        email,
        displayName,
        role,
        customPermissions,
        active,
        totpEnabled: reset2fa ? false : existing?.totpEnabled ?? false,
        totpSecret: reset2fa || !existing?.totpSecret ? generateTotpSecret() : existing.totpSecret,
        createdAt: existing?.createdAt || new Date().toISOString(),
        lastLoginAt: existing?.lastLoginAt,
      });

      appendEnterpriseAudit(
        req.adminSession!.email,
        req.adminSession!.role,
        'upsert_admin_role',
        email,
        `Role=${role}, Active=${active}, Reset2FA=${reset2fa}`
      );
      res.json({ ok: true });
    }
  );

  // System Config & Announcements & Audit Log
  router.post(
    '/private-admin/system-config',
    requireAuth,
    requireAdminPermission('settings:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const b = req.body ?? {};
      if (typeof b.platformName === 'string') estate.systemConfig.platformName = b.platformName.trim() || 'Advrt Verse AI';
      if (typeof b.etbExchangeRate === 'number' && b.etbExchangeRate > 0) estate.systemConfig.etbExchangeRate = b.etbExchangeRate;
      if (typeof b.taxRatePercent === 'number' && b.taxRatePercent >= 0 && b.taxRatePercent <= 50) estate.systemConfig.taxRatePercent = b.taxRatePercent;
      if (typeof b.maintenanceMode === 'boolean') estate.systemConfig.maintenanceMode = b.maintenanceMode;
      if (typeof b.registrationEnabled === 'boolean') estate.systemConfig.registrationEnabled = b.registrationEnabled;
      if (typeof b.freeTrialCredits === 'number' && b.freeTrialCredits >= 0) estate.systemConfig.freeTrialCredits = b.freeTrialCredits;
      if (typeof b.dailyCreditLimit === 'number' && b.dailyCreditLimit >= 0) estate.systemConfig.dailyCreditLimit = b.dailyCreditLimit;
      if (typeof b.requireAdmin2FA === 'boolean') estate.systemConfig.requireAdmin2FA = b.requireAdmin2FA;
      if (typeof b.popupDelaySeconds === 'number' && b.popupDelaySeconds >= 2) estate.systemConfig.popupDelaySeconds = b.popupDelaySeconds;
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'update_system_config', 'system', JSON.stringify(b));
      res.json({ systemConfig: estate.systemConfig });
    }
  );

  router.post(
    '/private-admin/announcements',
    requireAuth,
    requireAdminPermission('support:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const { id, title, message, active, deleteId } = req.body ?? {};
      if (deleteId) {
        estate.announcements = estate.announcements.filter((a) => a.id !== deleteId);
        persistEnterprise();
        res.json({ announcements: estate.announcements });
        return;
      }
      if (!title || !message) {
        res.status(400).json({ error: 'Announcement title and message are required.' });
        return;
      }
      if (id) {
        const existing = estate.announcements.find((a) => a.id === id);
        if (existing) {
          existing.title = String(title);
          existing.message = String(message);
          existing.active = active !== false;
        }
      } else {
        estate.announcements.unshift({
          id: uuidv4(),
          title: String(title),
          message: String(message),
          active: active !== false,
          createdBy: req.adminSession!.email,
          createdAt: new Date().toISOString(),
        });
      }
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'save_announcement', String(title), String(message));
      res.json({ announcements: estate.announcements });
    }
  );

  router.get(
    '/private-admin/audit-logs',
    requireAuth,
    requireAdminPermission('audit:read'),
    (_req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      res.json({ logs: estate.auditLogs });
    }
  );

  // =========================================================================
  // 3. ADVERTISING MANAGEMENT, BOOKING & REVENUE SYSTEM
  // =========================================================================
  router.get('/ads/active', (_req: Request, res: Response) => {
    sweepScheduledAndExpiredAds();
    const estate = getEnterpriseState();
    const activeAds = Object.values(estate.adCampaigns).filter((c) => {
      if (c.status !== 'Active') return false;
      if (c.paymentStatus !== 'paid') return false;
      if (c.cpmBudgetUsd > 0 && c.cpmSpentUsd >= c.cpmBudgetUsd) return false;
      const placement = estate.adPlacements[c.placementId];
      return Boolean(placement && placement.active);
    });

    res.json({
      ads: activeAds.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        placementId: c.placementId,
        mediaUrl: c.mediaUrl,
        mediaType: c.mediaType,
        targetUrl: c.targetUrl,
        priority: c.priority,
        frequencyCapPerUser: c.frequencyCapPerUser,
        deviceTargeting: c.deviceTargeting,
        autoplayVideo: c.autoplayVideo,
        mutedVideo: c.mutedVideo,
        advertiserName: c.advertiserName,
      })),
      placements: Object.values(estate.adPlacements),
      popupDelaySeconds: estate.systemConfig.popupDelaySeconds || 12,
      announcements: estate.announcements.filter((a) => a.active),
      adNetworks: estate.adNetworks.adsenseEnabled
        ? {
            adsenseEnabled: true,
            adsensePublisherId: estate.adNetworks.adsensePublisherId,
            separateDirectAds: estate.adNetworks.separateDirectAds,
            enableTestAds: estate.adNetworks.enableTestAds,
          }
        : { adsenseEnabled: false },
    });
  });

  router.post('/ads/impression', (req: Request, res: Response) => {
    const campaignId = String(req.body?.campaignId || '');
    const estate = getEnterpriseState();
    const camp = estate.adCampaigns[campaignId];
    if (!camp || camp.status !== 'Active') {
      res.json({ counted: false });
      return;
    }

    const dedupeKey = `imp:${req.ip || 'ip'}:${campaignId}`;
    const lastSeen = beaconRateMap.get(dedupeKey) || 0;
    const now = Date.now();
    const isUnique = now - lastSeen > 30_000;
    if (now - lastSeen < 5_000) {
      res.json({ counted: false });
      return;
    }
    beaconRateMap.set(dedupeKey, now);

    camp.impressions += 1;
    if (isUnique) camp.uniqueImpressions += 1;
    if (req.body?.videoView) camp.videoViews += 1;
    if (req.body?.videoCompleted) camp.videoCompletions += 1;

    if (camp.pricingModel === 'cpm' && camp.cpmBudgetUsd > 0) {
      const placement = estate.adPlacements[camp.placementId];
      const cpmRate = placement?.cpmUsd || 2;
      camp.cpmSpentUsd = Math.round((camp.cpmSpentUsd + cpmRate / 1000) * 10000) / 10000;
      if (camp.cpmSpentUsd >= camp.cpmBudgetUsd) {
        camp.status = 'Completed';
      }
    }
    camp.updatedAt = new Date().toISOString();
    persistEnterprise();
    res.json({ counted: true });
  });

  router.post('/ads/click', (req: Request, res: Response) => {
    const campaignId = String(req.body?.campaignId || '');
    const estate = getEnterpriseState();
    const camp = estate.adCampaigns[campaignId];
    if (!camp || camp.status !== 'Active') {
      res.json({ counted: false });
      return;
    }
    const dedupeKey = `clk:${req.ip || 'ip'}:${campaignId}`;
    const lastSeen = beaconRateMap.get(dedupeKey) || 0;
    const now = Date.now();
    if (now - lastSeen < 5_000) {
      res.json({ counted: false });
      return;
    }
    beaconRateMap.set(dedupeKey, now);

    camp.clicks += 1;
    camp.updatedAt = new Date().toISOString();
    persistEnterprise();
    res.json({ counted: true });
  });

  router.get('/ads/placements', (_req: Request, res: Response) => {
    const estate = getEnterpriseState();
    res.json({
      placements: Object.values(estate.adPlacements),
      etbExchangeRate: estate.systemConfig.etbExchangeRate,
      taxRatePercent: estate.systemConfig.taxRatePercent,
    });
  });

  router.post('/ads/calculate-price', (req: Request, res: Response) => {
    const { placementId, pricingModel, durationUnitCount, couponCode } = req.body ?? {};
    const calc = calculateAdCampaignPrice({
      placementId: placementId as AdPlacementId,
      pricingModel: (pricingModel || 'weekly') as PricingModel,
      durationUnitCount: Number(durationUnitCount || 1),
      couponCode: couponCode ? String(couponCode) : undefined,
    });
    if (!calc.ok) {
      res.status(400).json({ error: calc.error });
      return;
    }
    const estate = getEnterpriseState();
    res.json({
      ...calc,
      etbExchangeRate: estate.systemConfig.etbExchangeRate,
      totalAmountEtb: Math.round(calc.totalAmountUsd * estate.systemConfig.etbExchangeRate * 100) / 100,
    });
  });

  // Advertiser Authenticated Portal
  router.get('/ads/advertiser/me', requireAuth, (req: AuthRequest, res: Response) => {
    sweepScheduledAndExpiredAds();
    const estate = getEnterpriseState();
    const uid = req.user!.uid;
    const profile = estate.advertisers[uid] || null;
    const campaigns = Object.values(estate.adCampaigns)
      .filter((c) => c.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ profile, campaigns });
  });

  router.post('/ads/advertiser/profile', requireAuth, (req: AuthRequest, res: Response) => {
    const estate = getEnterpriseState();
    const uid = req.user!.uid;
    const now = new Date().toISOString();
    const existing = estate.advertisers[uid];
    const profile = {
      id: existing?.id || `adv_${uuidv4().slice(0, 8)}`,
      userId: uid,
      email: req.user!.email || existing?.email || '',
      companyName: String(req.body?.companyName || existing?.companyName || req.user?.name || 'Advertiser').trim(),
      website: req.body?.website ? String(req.body.website).trim() : existing?.website,
      contactPhone: req.body?.contactPhone ? String(req.body.contactPhone).trim() : existing?.contactPhone,
      logoUrl: req.body?.logoUrl ? String(req.body.logoUrl).trim() : existing?.logoUrl,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    estate.advertisers[uid] = profile;
    persistEnterprise();
    res.json({ profile });
  });

  router.post('/ads/advertiser/campaigns', requireAuth, (req: AuthRequest, res: Response) => {
    const estate = getEnterpriseState();
    const uid = req.user!.uid;
    const b = req.body ?? {};

    const title = String(b.title || '').trim();
    const targetUrl = String(b.targetUrl || '').trim();
    const mediaUrl = String(b.mediaUrl || '').trim();
    if (!title || !mediaUrl || !isValidHttpUrl(targetUrl)) {
      res.status(400).json({ error: 'Ad title, uploaded media, and a valid https:// destination URL are required.' });
      return;
    }

    const calc = calculateAdCampaignPrice({
      placementId: b.placementId as AdPlacementId,
      pricingModel: (b.pricingModel || 'weekly') as PricingModel,
      durationUnitCount: Number(b.durationUnitCount || 1),
      couponCode: b.couponCode ? String(b.couponCode) : undefined,
    });
    if (!calc.ok) {
      res.status(400).json({ error: calc.error });
      return;
    }

    const advertiserProfile = estate.advertisers[uid];
    const now = new Date().toISOString();
    const id = `cmp_${uuidv4().slice(0, 10)}`;
    const mediaType: 'image' | 'gif' | 'video' =
      b.mediaType === 'video' || mediaUrl.endsWith('.mp4') || mediaUrl.endsWith('.webm')
        ? 'video'
        : b.mediaType === 'gif' || mediaUrl.endsWith('.gif')
        ? 'gif'
        : 'image';

    const campaign: AdCampaignRecord = {
      id,
      advertiserId: advertiserProfile?.id || uid,
      userId: uid,
      advertiserName: String(b.advertiserName || advertiserProfile?.companyName || req.user?.name || 'Advertiser'),
      title,
      description: String(b.description || ''),
      placementId: b.placementId as AdPlacementId,
      mediaUrl,
      mediaType,
      targetUrl,
      pricingModel: (b.pricingModel || 'weekly') as PricingModel,
      durationUnitCount: Number(b.durationUnitCount || 1),
      currency: b.currency === 'ETB' ? 'ETB' : 'USD',
      baseAmountUsd: calc.baseAmountUsd,
      discountUsd: calc.discountUsd,
      taxUsd: calc.taxUsd,
      totalAmountUsd: calc.totalAmountUsd,
      couponCode: b.couponCode ? String(b.couponCode).toUpperCase() : undefined,
      paymentProvider: b.paymentProvider || 'paypal',
      paymentStatus: 'unpaid',
      status: 'Pending Payment',
      priority: 5,
      frequencyCapPerUser: Math.max(1, Math.min(20, Number(b.frequencyCapPerUser || 5))),
      deviceTargeting: {
        desktop: b.deviceTargeting?.desktop !== false,
        tablet: b.deviceTargeting?.tablet !== false,
        mobile: b.deviceTargeting?.mobile !== false,
      },
      autoplayVideo: Boolean(b.autoplayVideo),
      mutedVideo: b.mutedVideo !== false,
      startDate: b.startDate ? new Date(b.startDate).toISOString() : calc.startDate,
      endDate: b.endDate ? new Date(b.endDate).toISOString() : calc.endDate,
      cpmBudgetUsd: calc.cpmBudgetUsd,
      cpmSpentUsd: 0,
      impressions: 0,
      uniqueImpressions: 0,
      clicks: 0,
      videoViews: 0,
      videoCompletions: 0,
      createdAt: now,
      updatedAt: now,
    };

    if (campaign.couponCode && estate.adCoupons[campaign.couponCode]) {
      estate.adCoupons[campaign.couponCode].usesCount += 1;
    }

    estate.adCampaigns[id] = campaign;
    persistEnterprise();
    res.status(201).json({ campaign });
  });

  router.post('/ads/advertiser/campaigns/:id/payment-ref', requireAuth, (req: AuthRequest, res: Response) => {
    const estate = getEnterpriseState();
    const camp = estate.adCampaigns[req.params.id];
    if (!camp || camp.userId !== req.user!.uid) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const ref = String(req.body?.paymentReference || '').trim();
    const provider = String(req.body?.paymentProvider || camp.paymentProvider);
    if (ref.length < 4) {
      res.status(400).json({ error: 'Enter a valid PayPal, Telebirr, CBE Birr, or Bank transaction reference ID.' });
      return;
    }
    camp.paymentProvider = provider as AdCampaignRecord['paymentProvider'];
    camp.paymentReference = ref;
    camp.paymentStatus = 'pending_verification';
    camp.status = 'Pending Approval';
    camp.updatedAt = new Date().toISOString();
    persistEnterprise();
    res.json({ campaign: camp });
  });

  router.post('/ads/advertiser/campaigns/:id/pause', requireAuth, (req: AuthRequest, res: Response) => {
    const estate = getEnterpriseState();
    const camp = estate.adCampaigns[req.params.id];
    if (!camp || camp.userId !== req.user!.uid) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    if (camp.status === 'Active') {
      camp.status = 'Paused';
    } else if (camp.status === 'Paused' && camp.paymentStatus === 'paid') {
      camp.status = 'Active';
    }
    camp.updatedAt = new Date().toISOString();
    persistEnterprise();
    res.json({ campaign: camp });
  });

  // Admin Advertisement Manager Endpoints
  router.get(
    '/private-admin/ads',
    requireAuth,
    requireAdminPermission('ads:manage'),
    (_req: AdminAuthRequest, res: Response) => {
      sweepScheduledAndExpiredAds();
      const estate = getEnterpriseState();
      res.json({
        placements: Object.values(estate.adPlacements),
        campaigns: Object.values(estate.adCampaigns).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        advertisers: Object.values(estate.advertisers),
        coupons: Object.values(estate.adCoupons),
        adNetworks: estate.adNetworks,
        etbExchangeRate: estate.systemConfig.etbExchangeRate,
      });
    }
  );

  router.post(
    '/private-admin/ads/placements/:id',
    requireAuth,
    requireAdminPermission('ads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const id = req.params.id as AdPlacementId;
      const p = estate.adPlacements[id];
      if (!p) {
        res.status(404).json({ error: 'Ad placement not found.' });
        return;
      }
      const b = req.body ?? {};
      if (typeof b.dailyUsd === 'number' && b.dailyUsd >= 0) p.dailyUsd = b.dailyUsd;
      if (typeof b.weeklyUsd === 'number' && b.weeklyUsd >= 0) p.weeklyUsd = b.weeklyUsd;
      if (typeof b.monthlyUsd === 'number' && b.monthlyUsd >= 0) p.monthlyUsd = b.monthlyUsd;
      if (typeof b.cpmUsd === 'number' && b.cpmUsd >= 0) p.cpmUsd = b.cpmUsd;
      if (typeof b.active === 'boolean') p.active = b.active;
      if (b.rotationMode === 'equal' || b.rotationMode === 'priority' || b.rotationMode === 'weighted') {
        p.rotationMode = b.rotationMode;
      }
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'update_ad_placement', id, JSON.stringify(b));
      res.json({ placement: p });
    }
  );

  router.post(
    '/private-admin/ads/campaigns/:id/action',
    requireAuth,
    requireAdminPermission('ads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const id = req.params.id;
      const camp = estate.adCampaigns[id];
      if (!camp) {
        res.status(404).json({ error: 'Campaign not found.' });
        return;
      }
      const action = String(req.body?.action || '');
      if (action === 'delete') {
        delete estate.adCampaigns[id];
        persistEnterprise();
        appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'delete_ad_campaign', id, camp.title);
        res.json({ ok: true, deleted: true });
        return;
      }
      if (action === 'mark_paid') {
        camp.paymentStatus = 'paid';
        camp.status = new Date(camp.startDate).getTime() > Date.now() ? 'Scheduled' : 'Active';
      } else if (action === 'approve') {
        camp.paymentStatus = 'paid';
        camp.status = new Date(camp.startDate).getTime() > Date.now() ? 'Scheduled' : 'Active';
      } else if (action === 'reject') {
        camp.status = 'Rejected';
      } else if (action === 'pause') {
        camp.status = 'Paused';
      } else if (action === 'activate') {
        if (camp.paymentStatus !== 'paid') camp.paymentStatus = 'paid';
        camp.status = 'Active';
      } else if (action === 'refund') {
        camp.paymentStatus = 'refunded';
        camp.status = 'Refunded';
      }
      if (typeof req.body?.priority === 'number') {
        camp.priority = Math.max(1, Math.min(10, req.body.priority));
      }
      camp.updatedAt = new Date().toISOString();
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, `ad_campaign_${action}`, id, camp.title);
      res.json({ campaign: camp });
    }
  );

  router.post(
    '/private-admin/ads/campaigns/admin-create',
    requireAuth,
    requireAdminPermission('ads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const b = req.body ?? {};
      const title = String(b.title || '').trim();
      const mediaUrl = String(b.mediaUrl || '').trim();
      const targetUrl = String(b.targetUrl || 'https://advrtverse.ai').trim();
      if (!title || !mediaUrl || !isValidHttpUrl(targetUrl)) {
        res.status(400).json({ error: 'Title, media URL, and valid HTTP(S) target URL are required.' });
        return;
      }
      const now = new Date();
      const days = Math.max(1, Number(b.days || 30));
      const end = new Date(now.getTime() + days * 86400_000);
      const id = `cmp_${uuidv4().slice(0, 10)}`;
      const camp: AdCampaignRecord = {
        id,
        advertiserId: 'admin_direct',
        userId: req.user!.uid,
        advertiserName: String(b.advertiserName || 'Advrt Verse Partner'),
        title,
        description: String(b.description || ''),
        placementId: (b.placementId || 'homepage_hero_banner') as AdPlacementId,
        mediaUrl,
        mediaType: b.mediaType === 'video' ? 'video' : b.mediaType === 'gif' ? 'gif' : 'image',
        targetUrl,
        pricingModel: 'monthly',
        durationUnitCount: 1,
        currency: 'USD',
        baseAmountUsd: Number(b.amountUsd || 0),
        discountUsd: 0,
        taxUsd: 0,
        totalAmountUsd: Number(b.amountUsd || 0),
        paymentProvider: 'admin_direct',
        paymentReference: 'ADMIN_PUBLISHED',
        paymentStatus: 'paid',
        status: 'Active',
        priority: Number(b.priority || 8),
        frequencyCapPerUser: Number(b.frequencyCapPerUser || 5),
        deviceTargeting: { desktop: true, tablet: true, mobile: true },
        autoplayVideo: Boolean(b.autoplayVideo),
        mutedVideo: true,
        startDate: now.toISOString(),
        endDate: end.toISOString(),
        cpmBudgetUsd: 0,
        cpmSpentUsd: 0,
        impressions: 0,
        uniqueImpressions: 0,
        clicks: 0,
        videoViews: 0,
        videoCompletions: 0,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
      estate.adCampaigns[id] = camp;
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'admin_create_ad', id, title);
      res.status(201).json({ campaign: camp });
    }
  );

  router.post(
    '/private-admin/ads/coupons',
    requireAuth,
    requireAdminPermission('ads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const code = String(req.body?.code || '').trim().toUpperCase();
      if (!code) {
        res.status(400).json({ error: 'Coupon code is required.' });
        return;
      }
      estate.adCoupons[code] = {
        code,
        discountPercent: Math.max(1, Math.min(90, Number(req.body?.discountPercent || 15))),
        active: req.body?.active !== false,
        maxUses: Math.max(1, Number(req.body?.maxUses || 100)),
        usesCount: estate.adCoupons[code]?.usesCount || 0,
      };
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'save_ad_coupon', code, JSON.stringify(estate.adCoupons[code]));
      res.json({ coupons: Object.values(estate.adCoupons) });
    }
  );

  router.post(
    '/private-admin/ads/networks',
    requireAuth,
    requireAdminPermission('ads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const b = req.body ?? {};
      estate.adNetworks = {
        adsensePublisherId: String(b.adsensePublisherId ?? estate.adNetworks.adsensePublisherId).trim(),
        adsenseEnabled: typeof b.adsenseEnabled === 'boolean' ? b.adsenseEnabled : estate.adNetworks.adsenseEnabled,
        adManagerNetworkCode: String(b.adManagerNetworkCode ?? estate.adNetworks.adManagerNetworkCode).trim(),
        adManagerEnabled: typeof b.adManagerEnabled === 'boolean' ? b.adManagerEnabled : estate.adNetworks.adManagerEnabled,
        admobAppId: String(b.admobAppId ?? estate.adNetworks.admobAppId).trim(),
        admobEnabled: typeof b.admobEnabled === 'boolean' ? b.admobEnabled : estate.adNetworks.admobEnabled,
        separateDirectAds: typeof b.separateDirectAds === 'boolean' ? b.separateDirectAds : estate.adNetworks.separateDirectAds,
        enableTestAds: typeof b.enableTestAds === 'boolean' ? b.enableTestAds : estate.adNetworks.enableTestAds,
      };
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'update_ad_networks', 'ads', JSON.stringify(estate.adNetworks));
      res.json({ adNetworks: estate.adNetworks });
    }
  );

  // =========================================================================
  // 4. COMPLETE SEO & ASO PLATFORM ENDPOINTS
  // =========================================================================
  router.post('/seo/audit', requireAuth, async (req: AuthRequest, res: Response) => {
    const url = String(req.body?.url || '').trim();
    if (!url) {
      res.status(400).json({ error: 'Website URL is required for technical inspection.' });
      return;
    }
    try {
      const result = await runLiveTechnicalSeoAudit(url, Boolean(req.body?.includeAiAdvice !== false));
      res.json({ audit: result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to audit target URL.' });
    }
  });

  router.post('/seo/ai-tool', requireAuth, async (req: AuthRequest, res: Response) => {
    const uid = req.user!.uid;
    const email = req.user!.email || '';
    const b = req.body ?? {};
    const tool = b.tool as 'keywords' | 'meta' | 'content' | 'schema' | 'sitemap_robots' | 'aso';

    if (!tool || !b.topicOrUrl) {
      res.status(400).json({ error: 'Tool type and topic or URL are required.' });
      return;
    }

    if (tool === 'sitemap_robots') {
      const result = await runSeoAiTool({ tool, topicOrUrl: String(b.topicOrUrl) });
      res.json({ result });
      return;
    }

    const cost = calculateCreditCost({ operation: 'marketing' });
    const reservation = reserveCredits({
      uid,
      email,
      cost,
      operation: `seo_${tool}`,
      provider: 'gemini-4-hydrogen',
      note: `SEO Studio (${tool}): ${String(b.topicOrUrl).slice(0, 60)}`,
    });
    if (!reservation.ok) {
      res.status(402).json({ error: reservation.error, balance: reservation.balance });
      return;
    }

    try {
      const result = await runSeoAiTool({
        tool,
        topicOrUrl: String(b.topicOrUrl),
        targetMarket: b.targetMarket ? String(b.targetMarket) : undefined,
        language: b.language ? String(b.language) : undefined,
        businessName: b.businessName ? String(b.businessName) : undefined,
      });
      settleCreditTx(reservation.tx.id);
      res.json({ result, creditsRemaining: ensureAccount(uid, email).creditsBalance });
    } catch (err) {
      refundCreditTx(reservation.tx.id, 'SEO tool error');
      res.status(500).json({ error: formatGeminiError(err) });
    }
  });

  router.get('/seo/projects', requireAuth, (req: AuthRequest, res: Response) => {
    const estate = getEnterpriseState();
    const list = Object.values(estate.seoProjects)
      .filter((p) => p.userId === req.user!.uid)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ projects: list });
  });

  router.post('/seo/projects', requireAuth, (req: AuthRequest, res: Response) => {
    const estate = getEnterpriseState();
    const uid = req.user!.uid;
    const b = req.body ?? {};
    const id = b.id && estate.seoProjects[b.id]?.userId === uid ? String(b.id) : `seo_${uuidv4().slice(0, 10)}`;
    const now = new Date().toISOString();
    const prev = estate.seoProjects[id];
    estate.seoProjects[id] = {
      id,
      userId: uid,
      name: String(b.name || prev?.name || 'Website SEO Project'),
      url: String(b.url || prev?.url || ''),
      category: String(b.category || prev?.category || 'General'),
      targetKeywords: Array.isArray(b.targetKeywords) ? b.targetKeywords : prev?.targetKeywords || [],
      lastScore: typeof b.lastScore === 'number' ? b.lastScore : prev?.lastScore,
      lastAuditedAt: b.lastAuditedAt ? String(b.lastAuditedAt) : prev?.lastAuditedAt,
      lastAuditSummary: b.lastAuditSummary || prev?.lastAuditSummary,
      metaTitle: b.metaTitle ?? prev?.metaTitle,
      metaDescription: b.metaDescription ?? prev?.metaDescription,
      canonicalUrl: b.canonicalUrl ?? prev?.canonicalUrl,
      robotsTxt: b.robotsTxt ?? prev?.robotsTxt,
      sitemapXml: b.sitemapXml ?? prev?.sitemapXml,
      schemaJsonLd: b.schemaJsonLd ?? prev?.schemaJsonLd,
      asoTitle: b.asoTitle ?? prev?.asoTitle,
      asoSubtitle: b.asoSubtitle ?? prev?.asoSubtitle,
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };
    persistEnterprise();
    res.json({ project: estate.seoProjects[id] });
  });

  router.delete('/seo/projects/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const estate = getEnterpriseState();
    const proj = estate.seoProjects[req.params.id];
    if (!proj || proj.userId !== req.user!.uid) {
      res.status(404).json({ error: 'SEO project not found.' });
      return;
    }
    delete estate.seoProjects[req.params.id];
    persistEnterprise();
    res.json({ ok: true });
  });

  router.get(
    '/private-admin/seo',
    requireAuth,
    requireAdminPermission('seo:manage'),
    (_req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      res.json({ projects: Object.values(estate.seoProjects) });
    }
  );

  // =========================================================================
  // 5. EMAIL VERIFICATION & ADMIN EMAIL MANAGEMENT SYSTEM
  // =========================================================================
  router.post('/email/request-verification', requireAuth, async (req: AuthRequest, res: Response) => {
    const email = req.user!.email;
    if (!email) {
      res.status(400).json({ error: 'Signed-in account does not have an email address.' });
      return;
    }
    const result = await issueAndSendVerificationEmail({
      userId: req.user!.uid,
      email,
      displayName: req.user!.name || email.split('@')[0],
    });
    if (!result.ok) {
      res.status(result.retryAfterSeconds ? 429 : 503).json({ error: result.error });
      return;
    }
    res.json({ ok: true, expiresInMinutes: result.expiresInMinutes });
  });

  router.post('/email/verify-token', (req: Request, res: Response) => {
    const token = String(req.body?.token || '');
    const result = redeemVerificationToken(token);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  router.get('/email/preferences', requireAuth, (req: AuthRequest, res: Response) => {
    const email = (req.user!.email || '').toLowerCase();
    const sub = ensureSubscriberRecord({
      userId: req.user!.uid,
      email,
      name: req.user!.name || email.split('@')[0],
      emailVerified: req.user!.email_verified === true,
    });
    res.json({ subscriber: sub });
  });

  router.post('/email/preferences', requireAuth, (req: AuthRequest, res: Response) => {
    const email = (req.user!.email || '').toLowerCase();
    const sub = ensureSubscriberRecord({
      userId: req.user!.uid,
      email,
      name: req.user!.name || email.split('@')[0],
      consentedMarketing: Boolean(req.body?.consentedMarketing),
    });
    res.json({ subscriber: sub });
  });

  router.post('/email/unsubscribe', (req: Request, res: Response) => {
    const token = String(req.body?.token || '').trim();
    const estate = getEnterpriseState();
    const sub = Object.values(estate.emailSubscribers).find((s) => s.unsubscribeToken === token);
    if (!sub) {
      res.status(404).json({ error: 'Subscription record not found.' });
      return;
    }
    sub.unsubscribed = true;
    sub.consentedMarketing = false;
    persistEnterprise();
    res.json({ ok: true, email: sub.email });
  });

  // Admin Email Suite Routes
  router.get(
    '/private-admin/email/state',
    requireAuth,
    requireAdminPermission('email:manage'),
    (_req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      res.json({
        settings: estate.emailSettings,
        providerStatus: getProviderConfigurationStatus(),
        templates: Object.values(estate.emailTemplates),
        subscribers: Object.values(estate.emailSubscribers),
        campaigns: Object.values(estate.emailCampaigns).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        logs: estate.emailLogs.slice(0, 150),
      });
    }
  );

  router.post(
    '/private-admin/email/settings',
    requireAuth,
    requireAdminPermission('email:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const b = req.body ?? {};
      const validProviders = new Set(['smtp', 'gmail', 'brevo', 'sendgrid', 'mailgun', 'ses', 'resend']);
      if (validProviders.has(b.activeProvider)) estate.emailSettings.activeProvider = b.activeProvider;
      if (typeof b.smtpHost === 'string') estate.emailSettings.smtpHost = b.smtpHost.trim();
      if (typeof b.smtpPort === 'number') estate.emailSettings.smtpPort = b.smtpPort;
      if (typeof b.smtpSecure === 'boolean') estate.emailSettings.smtpSecure = b.smtpSecure;
      if (typeof b.smtpUser === 'string') estate.emailSettings.smtpUser = b.smtpUser.trim();
      if (typeof b.senderEmail === 'string') estate.emailSettings.senderEmail = b.senderEmail.trim();
      if (typeof b.senderName === 'string') estate.emailSettings.senderName = b.senderName.trim();
      if (typeof b.replyToEmail === 'string') estate.emailSettings.replyToEmail = b.replyToEmail.trim();
      if (typeof b.tokenExpiryMinutes === 'number') estate.emailSettings.tokenExpiryMinutes = Math.max(10, Math.min(120, b.tokenExpiryMinutes));
      if (typeof b.resendCooldownSeconds === 'number') estate.emailSettings.resendCooldownSeconds = Math.max(30, Math.min(300, b.resendCooldownSeconds));
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'update_email_settings', 'email', estate.emailSettings.activeProvider);
      res.json({ settings: estate.emailSettings, providerStatus: getProviderConfigurationStatus() });
    }
  );

  router.post(
    '/private-admin/email/test-connection',
    requireAuth,
    requireAdminPermission('email:manage'),
    async (req: AdminAuthRequest, res: Response) => {
      const result = await testSmtpConnection();
      appendEnterpriseAudit(
        req.adminSession!.email,
        req.adminSession!.role,
        'test_email_connection',
        'email',
        result.ok ? 'Connection verified' : result.error
      );
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  router.post(
    '/private-admin/email/send-test',
    requireAuth,
    requireAdminPermission('email:manage'),
    async (req: AdminAuthRequest, res: Response) => {
      const toEmail = String(req.body?.toEmail || req.adminSession!.email).trim();
      const templateKey = String(req.body?.templateKey || 'welcome');
      const estate = getEnterpriseState();
      const tmpl = estate.emailTemplates[templateKey] || Object.values(estate.emailTemplates)[0];
      const vars = {
        user_name: String(req.body?.sampleName || 'Creator'),
        user_email: toEmail,
        verification_link: `${getAppBaseUrl()}/verify-email?token=sample_preview`,
        reset_password_link: `${getAppBaseUrl()}/`,
        order_number: 'ORD-PREVIEW-1001',
        invoice_number: 'INV-PREVIEW-1001',
        payment_amount: '79.00',
        currency: 'USD',
      };
      const subject = renderEmailPlaceholders(tmpl.subject, vars, false);
      const heading = renderEmailPlaceholders(tmpl.heading, vars, false);
      const bodyHtml = renderEmailPlaceholders(tmpl.bodyHtml, vars, true);
      const html = buildBrandedHtmlEmail({
        heading,
        bodyHtml,
        ctaLabel: tmpl.ctaLabel,
        ctaUrl: tmpl.ctaUrlPlaceholder ? renderEmailPlaceholders(tmpl.ctaUrlPlaceholder, vars, false) : undefined,
      });

      const sent = await dispatchTransactionalEmail({
        toEmail,
        subject: `[Test] ${subject}`,
        html,
        templateKey,
      });
      if (!sent.ok) {
        res.status(400).json({ error: sent.error });
        return;
      }
      res.json({ ok: true, messageId: sent.messageId });
    }
  );

  router.post(
    '/private-admin/email/templates',
    requireAuth,
    requireAdminPermission('email:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const b = req.body ?? {};
      const key = String(b.key || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      if (!key || !b.subject || !b.heading) {
        res.status(400).json({ error: 'Template key, subject, and heading are required.' });
        return;
      }
      estate.emailTemplates[key] = {
        id: key,
        key,
        name: String(b.name || key),
        subject: String(b.subject),
        heading: String(b.heading),
        bodyHtml: String(b.bodyHtml || '<p></p>'),
        ctaLabel: b.ctaLabel ? String(b.ctaLabel) : undefined,
        ctaUrlPlaceholder: b.ctaUrlPlaceholder ? String(b.ctaUrlPlaceholder) : undefined,
        category: b.category === 'business' || b.category === 'admin' || b.category === 'marketing' ? b.category : 'account',
        updatedAt: new Date().toISOString(),
      };
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'save_email_template', key, String(b.subject));
      res.json({ template: estate.emailTemplates[key] });
    }
  );

  router.post(
    '/private-admin/email/campaigns/send',
    requireAuth,
    requireAdminPermission('email:manage'),
    async (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const status = getProviderConfigurationStatus();
      if (!status.configured) {
        res.status(400).json({ error: status.reason || 'Configure a real SMTP or Email API provider first.' });
        return;
      }
      const { name, subject, heading, bodyHtml, ctaLabel, ctaUrl } = req.body ?? {};
      if (!name || !subject || !bodyHtml) {
        res.status(400).json({ error: 'Campaign name, subject, and body content are required.' });
        return;
      }
      const eligibleSubscribers = Object.values(estate.emailSubscribers).filter(
        (s) => s.consentedMarketing && !s.unsubscribed && !s.bounced
      );
      if (eligibleSubscribers.length === 0) {
        res.status(400).json({ error: 'No consenting marketing subscribers available to send to.' });
        return;
      }

      let sentCount = 0;
      let failedCount = 0;
      const baseUrl = getAppBaseUrl();
      for (const sub of eligibleSubscribers) {
        const renderedSubj = renderEmailPlaceholders(String(subject), { user_name: sub.name, user_email: sub.email }, false);
        const renderedBody = renderEmailPlaceholders(String(bodyHtml), { user_name: sub.name, user_email: sub.email }, true);
        const html = buildBrandedHtmlEmail({
          heading: renderEmailPlaceholders(String(heading || name), { user_name: sub.name }, false),
          bodyHtml: renderedBody,
          ctaLabel: ctaLabel ? String(ctaLabel) : undefined,
          ctaUrl: ctaUrl ? String(ctaUrl) : undefined,
          unsubscribeUrl: `${baseUrl}/unsubscribe?token=${encodeURIComponent(sub.unsubscribeToken)}`,
        });
        const r = await dispatchTransactionalEmail({
          toEmail: sub.email,
          subject: renderedSubj,
          html,
          templateKey: 'campaign_broadcast',
        });
        if (r.ok) sentCount += 1;
        else failedCount += 1;
      }

      const campId = `ec_${uuidv4().slice(0, 8)}`;
      estate.emailCampaigns[campId] = {
        id: campId,
        name: String(name),
        templateId: 'campaign_broadcast',
        subject: String(subject),
        contentHtml: String(bodyHtml),
        status: 'completed',
        totalRecipients: eligibleSubscribers.length,
        sentCount,
        failedCount,
        createdBy: req.adminSession!.email,
        createdAt: new Date().toISOString(),
      };
      persistEnterprise();
      appendEnterpriseAudit(
        req.adminSession!.email,
        req.adminSession!.role,
        'send_email_campaign',
        campId,
        `Sent=${sentCount}, Failed=${failedCount}`
      );
      res.json({ campaign: estate.emailCampaigns[campId] });
    }
  );

  // =========================================================================
  // 6. APP DOWNLOAD CENTER & RELEASE BINARIES (/api/downloads/*)
  // =========================================================================
  router.get('/downloads/releases', (_req: Request, res: Response) => {
    const estate = getEnterpriseState();
    const published = Object.values(estate.appReleases)
      .filter((r) => r.isPublished)
      .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
    res.json({
      releases: published,
      downloadCounters: estate.downloadCounters,
    });
  });

  router.get('/downloads/file/:id', (req: Request, res: Response) => {
    const estate = getEnterpriseState();
    const rel = estate.appReleases[req.params.id];
    if (!rel || !rel.isPublished) {
      res.status(404).json({ error: 'App release file not found or not published.' });
      return;
    }
    const basename = rel.storedFilename ? path.basename(rel.storedFilename) : path.basename(rel.downloadUrl);
    if (!/^[a-zA-Z0-9_.\-]+$/.test(basename)) {
      res.status(400).json({ error: 'Invalid release file reference.' });
      return;
    }
    const resolved = path.resolve(RELEASES_DIR, basename);
    if (!resolved.startsWith(RELEASES_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Release binary file has not been uploaded yet.' });
      return;
    }
    rel.downloadsCount += 1;
    estate.downloadCounters[rel.platform] = (estate.downloadCounters[rel.platform] || 0) + 1;
    persistEnterprise();
    res.download(resolved, `AdvrtVerseAI-${rel.platform}-${rel.version}${path.extname(basename)}`);
  });

  router.post('/downloads/track-pwa-install', (req: Request, res: Response) => {
    const platform = String(req.body?.platform || 'web') as AppPlatformId;
    const estate = getEnterpriseState();
    estate.downloadCounters[platform] = (estate.downloadCounters[platform] || 0) + 1;
    persistEnterprise();
    res.json({ ok: true });
  });

  router.get('/downloads/qr', async (req: Request, res: Response) => {
    const targetPath = String(req.query.path || '/download');
    const safePath = targetPath.startsWith('/') ? targetPath : '/download';
    const fullUrl = `${getAppBaseUrl()}${safePath}`;
    const format = String(req.query.format || 'png').toLowerCase();

    try {
      if (format === 'svg') {
        const svg = await QRCode.toString(fullUrl, { type: 'svg', width: 320, margin: 1 });
        res.setHeader('Content-Type', 'image/svg+xml');
        if (req.query.download === '1') {
          res.setHeader('Content-Disposition', 'attachment; filename="advrt-verse-download-qr.svg"');
        }
        res.send(svg);
        return;
      }
      const pngBuffer = await QRCode.toBuffer(fullUrl, { type: 'png', width: 360, margin: 2 });
      res.setHeader('Content-Type', 'image/png');
      if (req.query.download === '1') {
        res.setHeader('Content-Disposition', 'attachment; filename="advrt-verse-download-qr.png"');
      }
      res.send(pngBuffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate QR code.' });
    }
  });

  // Admin Release Management
  router.get(
    '/private-admin/releases',
    requireAuth,
    requireAdminPermission('downloads:manage'),
    (_req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      res.json({
        releases: Object.values(estate.appReleases).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        downloadCounters: estate.downloadCounters,
      });
    }
  );

  router.post(
    '/private-admin/releases/upload',
    requireAuth,
    requireAdminPermission('downloads:manage'),
    releaseUpload.single('file'),
    (req: AdminAuthRequest, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: 'Please select an app installer file to upload.' });
        return;
      }
      const b = req.body ?? {};
      const platform = String(b.platform || 'android') as AppPlatformId;
      const packageType = String(b.packageType || 'apk') as AppReleaseRecord['packageType'];
      const version = String(b.version || '1.0.0').trim();
      const channel = b.channel === 'Beta' ? 'Beta' : 'Stable';
      const fileBuf = fs.readFileSync(req.file.path);
      const sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
      const mb = Math.round((req.file.size / (1024 * 1024)) * 100) / 100;
      const now = new Date().toISOString();
      const id = `rel_${uuidv4().slice(0, 10)}`;

      const estate = getEnterpriseState();
      if (b.isLatest !== 'false') {
        for (const r of Object.values(estate.appReleases)) {
          if (r.platform === platform && r.packageType === packageType) {
            r.isLatest = false;
          }
        }
      }

      const record: AppReleaseRecord = {
        id,
        platform,
        packageType,
        version,
        channel,
        releaseDate: now.slice(0, 10),
        minOsVersion: String(b.minOsVersion || 'Current OS'),
        fileSizeBytes: req.file.size,
        fileSizeLabel: `${mb} MB`,
        sha256,
        downloadUrl: `/api/downloads/file/${id}`,
        instructions: String(b.instructions || `Install ${version} package and sign in with your Advrt Verse AI account.`),
        releaseNotes: String(b.releaseNotes || 'Production build verified.'),
        isLatest: b.isLatest !== 'false',
        isRecommended: b.isRecommended !== 'false',
        isPublished: b.isPublished !== 'false',
        downloadsCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      const ext = path.extname(req.file.filename);
      const cleanFilename = `${id}${ext}`;
      fs.renameSync(req.file.path, path.join(RELEASES_DIR, cleanFilename));
      record.storedFilename = cleanFilename;
      record.downloadUrl = `/api/downloads/file/${id}`;

      estate.appReleases[id] = record;
      persistEnterprise();
      appendEnterpriseAudit(
        req.adminSession!.email,
        req.adminSession!.role,
        'upload_app_release',
        id,
        `${platform}/${packageType} v${version} (${mb} MB, SHA256: ${sha256.slice(0, 12)}...)`
      );
      res.status(201).json({ release: record });
    }
  );

  router.post(
    '/private-admin/releases/store-link',
    requireAuth,
    requireAdminPermission('downloads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const b = req.body ?? {};
      const storeUrl = String(b.storeUrl || '').trim();
      if (!isValidHttpUrl(storeUrl)) {
        res.status(400).json({ error: 'Valid https:// store URL is required.' });
        return;
      }
      const estate = getEnterpriseState();
      const now = new Date().toISOString();
      const id = `rel_${uuidv4().slice(0, 10)}`;
      const rec: AppReleaseRecord = {
        id,
        platform: (b.platform || 'ios') as AppPlatformId,
        packageType: (b.packageType || 'app_store') as AppReleaseRecord['packageType'],
        version: String(b.version || '1.0.0'),
        channel: b.channel === 'Beta' ? 'Beta' : 'Stable',
        releaseDate: now.slice(0, 10),
        minOsVersion: String(b.minOsVersion || 'Current OS'),
        fileSizeBytes: 0,
        fileSizeLabel: 'Official Store',
        sha256: '',
        downloadUrl: '',
        storeUrl,
        instructions: String(b.instructions || 'Install directly from the official store listing.'),
        releaseNotes: String(b.releaseNotes || 'Verified official store release.'),
        isLatest: b.isLatest !== false,
        isRecommended: b.isRecommended !== false,
        isPublished: b.isPublished !== false,
        downloadsCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      estate.appReleases[id] = rec;
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'save_store_release', id, `${rec.platform} -> ${storeUrl}`);
      res.status(201).json({ release: rec });
    }
  );

  router.post(
    '/private-admin/releases/:id/toggle',
    requireAuth,
    requireAdminPermission('downloads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const rel = estate.appReleases[req.params.id];
      if (!rel) {
        res.status(404).json({ error: 'Release not found.' });
        return;
      }
      if (typeof req.body?.isPublished === 'boolean') rel.isPublished = req.body.isPublished;
      if (typeof req.body?.isLatest === 'boolean') rel.isLatest = req.body.isLatest;
      if (typeof req.body?.isRecommended === 'boolean') rel.isRecommended = req.body.isRecommended;
      rel.updatedAt = new Date().toISOString();
      persistEnterprise();
      res.json({ release: rel });
    }
  );

  router.delete(
    '/private-admin/releases/:id',
    requireAuth,
    requireAdminPermission('downloads:manage'),
    (req: AdminAuthRequest, res: Response) => {
      const estate = getEnterpriseState();
      const rel = estate.appReleases[req.params.id];
      if (!rel) {
        res.status(404).json({ error: 'Release not found.' });
        return;
      }
      if (rel.downloadUrl) {
        const fname = path.basename(rel.downloadUrl);
        const resolved = path.resolve(RELEASES_DIR, fname);
        if (resolved.startsWith(RELEASES_DIR + path.sep) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
      }
      delete estate.appReleases[req.params.id];
      persistEnterprise();
      appendEnterpriseAudit(req.adminSession!.email, req.adminSession!.role, 'delete_app_release', req.params.id, `${rel.platform} v${rel.version}`);
      res.json({ ok: true });
    }
  );

  return router;
}
