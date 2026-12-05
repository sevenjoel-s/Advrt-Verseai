import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  AdminMember,
  AdminPermission,
  AdminRole,
  ROLE_DEFAULT_PERMISSIONS,
  generateTotpSecret,
} from './adminAuth.ts';
import { ADMIN_EMAIL } from './firebaseAdmin.ts';
import { DB_DIR, STORAGE_ROOT } from './store.ts';

export const RELEASES_DIR = path.join(STORAGE_ROOT, 'releases');
fs.mkdirSync(RELEASES_DIR, { recursive: true });

export type AdPlacementId =
  | 'top_header_banner'
  | 'homepage_hero_banner'
  | 'homepage_promo_section'
  | 'left_sidebar'
  | 'right_sidebar'
  | 'middle_content'
  | 'between_products'
  | 'category_pages'
  | 'search_results'
  | 'footer_banner'
  | 'popup_ad'
  | 'floating_ad'
  | 'mobile_top_banner'
  | 'mobile_bottom_banner'
  | 'mobile_in_feed'
  | 'mobile_fullscreen'
  | 'mobile_video'
  | 'mobile_sponsored';

export type CampaignStatus =
  | 'Draft'
  | 'Pending Payment'
  | 'Paid'
  | 'Pending Approval'
  | 'Approved'
  | 'Scheduled'
  | 'Active'
  | 'Paused'
  | 'Rejected'
  | 'Completed'
  | 'Expired'
  | 'Cancelled'
  | 'Refunded';

export type PricingModel = 'daily' | 'weekly' | 'monthly' | 'cpm';

export interface AdPlacementConfig {
  id: AdPlacementId;
  surface: 'website' | 'mobile';
  name: string;
  description: string;
  dailyUsd: number;
  weeklyUsd: number;
  monthlyUsd: number;
  cpmUsd: number;
  rotationMode: 'equal' | 'priority' | 'weighted';
  active: boolean;
  recommendedSize: string;
}

export interface AdvertiserProfile {
  id: string;
  userId: string;
  email: string;
  companyName: string;
  logoUrl?: string;
  website?: string;
  contactPhone?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdCampaignRecord {
  id: string;
  advertiserId: string;
  userId: string;
  advertiserName: string;
  title: string;
  description: string;
  placementId: AdPlacementId;
  mediaUrl: string;
  mediaType: 'image' | 'gif' | 'video';
  targetUrl: string;
  pricingModel: PricingModel;
  durationUnitCount: number;
  currency: 'USD' | 'ETB';
  baseAmountUsd: number;
  discountUsd: number;
  taxUsd: number;
  totalAmountUsd: number;
  couponCode?: string;
  paymentProvider: 'paypal' | 'stripe' | 'telebirr' | 'cbe_birr' | 'bank_transfer' | 'admin_direct';
  paymentReference?: string;
  paymentStatus: 'unpaid' | 'pending_verification' | 'paid' | 'failed' | 'refunded';
  status: CampaignStatus;
  priority: number;
  frequencyCapPerUser: number;
  deviceTargeting: { desktop: boolean; tablet: boolean; mobile: boolean };
  autoplayVideo: boolean;
  mutedVideo: boolean;
  startDate: string;
  endDate: string;
  cpmBudgetUsd: number;
  cpmSpentUsd: number;
  impressions: number;
  uniqueImpressions: number;
  clicks: number;
  videoViews: number;
  videoCompletions: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdCouponRecord {
  code: string;
  discountPercent: number;
  active: boolean;
  maxUses: number;
  usesCount: number;
  expiresAt?: string;
}

export interface AdNetworkConfig {
  adsensePublisherId: string;
  adsenseEnabled: boolean;
  adManagerNetworkCode: string;
  adManagerEnabled: boolean;
  admobAppId: string;
  admobEnabled: boolean;
  separateDirectAds: boolean;
  enableTestAds: boolean;
}

export interface SeoProjectRecord {
  id: string;
  userId: string;
  name: string;
  url: string;
  category: string;
  targetKeywords: string[];
  lastScore?: number;
  lastAuditedAt?: string;
  lastAuditSummary?: Record<string, unknown>;
  metaTitle?: string;
  metaDescription?: string;
  canonicalUrl?: string;
  robotsTxt?: string;
  sitemapXml?: string;
  schemaJsonLd?: string;
  asoTitle?: string;
  asoSubtitle?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailVerificationTokenRecord {
  tokenHash: string;
  userId: string;
  email: string;
  displayName: string;
  expiresAtMs: number;
  used: boolean;
  createdAt: string;
}

export interface EmailSubscriberRecord {
  id: string;
  email: string;
  name: string;
  consentedMarketing: boolean;
  emailVerified: boolean;
  verifiedAt?: string;
  unsubscribed: boolean;
  unsubscribeToken: string;
  bounced: boolean;
  createdAt: string;
}

export interface EmailTemplateRecord {
  id: string;
  key: string;
  name: string;
  subject: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrlPlaceholder?: string;
  category: 'account' | 'business' | 'admin' | 'marketing';
  updatedAt: string;
}

export interface EmailCampaignRecord {
  id: string;
  name: string;
  templateId: string;
  subject: string;
  contentHtml: string;
  bannerUrl?: string;
  status: 'draft' | 'scheduled' | 'sending' | 'paused' | 'completed';
  scheduledFor?: string;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  createdBy: string;
  createdAt: string;
}

export interface EmailDeliveryLogRecord {
  id: string;
  toEmail: string;
  subject: string;
  templateKey: string;
  provider: string;
  status: 'accepted' | 'delivered' | 'failed' | 'bounced';
  providerMessageId?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface EmailProviderSettings {
  activeProvider: 'smtp' | 'gmail' | 'brevo' | 'sendgrid' | 'mailgun' | 'ses' | 'resend';
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  senderEmail: string;
  senderName: string;
  replyToEmail: string;
  tokenExpiryMinutes: number;
  resendCooldownSeconds: number;
  testedOk: boolean;
  lastTestedAt?: string;
}

export type AppPlatformId = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'chromebook' | 'web';

export interface AppReleaseRecord {
  id: string;
  platform: AppPlatformId;
  packageType:
    | 'apk'
    | 'play_store'
    | 'app_store'
    | 'testflight'
    | 'exe'
    | 'msix'
    | 'dmg'
    | 'pkg'
    | 'appimage'
    | 'deb'
    | 'rpm'
    | 'pwa';
  version: string;
  channel: 'Stable' | 'Beta';
  releaseDate: string;
  minOsVersion: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  sha256: string;
  storedFilename?: string;
  downloadUrl: string;
  storeUrl?: string;
  instructions: string;
  releaseNotes: string;
  isLatest: boolean;
  isRecommended: boolean;
  isPublished: boolean;
  downloadsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export interface SystemConfig {
  platformName: string;
  etbExchangeRate: number;
  taxRatePercent: number;
  maintenanceMode: boolean;
  registrationEnabled: boolean;
  freeTrialCredits: number;
  dailyCreditLimit: number;
  sessionTimeoutMinutes: number;
  requireAdmin2FA: boolean;
  popupDelaySeconds: number;
}

export interface EnterpriseAuditRecord {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetId: string;
  details: string;
  createdAt: string;
}

interface EnterpriseState {
  adminPasscodeHash: string | null;
  adminMembers: Record<string, AdminMember>;
  bannedUids: Record<string, { reason: string; bannedAt: string }>;
  adPlacements: Record<AdPlacementId, AdPlacementConfig>;
  advertisers: Record<string, AdvertiserProfile>;
  adCampaigns: Record<string, AdCampaignRecord>;
  adCoupons: Record<string, AdCouponRecord>;
  adNetworks: AdNetworkConfig;
  seoProjects: Record<string, SeoProjectRecord>;
  emailVerifications: Record<string, EmailVerificationTokenRecord>;
  emailResendTimestamps: Record<string, number>;
  emailSubscribers: Record<string, EmailSubscriberRecord>;
  emailTemplates: Record<string, EmailTemplateRecord>;
  emailCampaigns: Record<string, EmailCampaignRecord>;
  emailLogs: EmailDeliveryLogRecord[];
  emailSettings: EmailProviderSettings;
  appReleases: Record<string, AppReleaseRecord>;
  downloadCounters: Record<string, number>;
  announcements: AnnouncementRecord[];
  systemConfig: SystemConfig;
  auditLogs: EnterpriseAuditRecord[];
}

const ENTERPRISE_DB_PATH = path.join(DB_DIR, 'enterprise.json');

const DEFAULT_PLACEMENTS: Record<AdPlacementId, AdPlacementConfig> = {
  top_header_banner: {
    id: 'top_header_banner',
    surface: 'website',
    name: 'Top Header Banner',
    description: 'Full-width promotional banner displayed above primary site navigation.',
    dailyUsd: 3,
    weeklyUsd: 15,
    monthlyUsd: 50,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '1200×90px',
  },
  homepage_hero_banner: {
    id: 'homepage_hero_banner',
    surface: 'website',
    name: 'Homepage Premium Banner',
    description: 'High-visibility showcase banner below the homepage hero section.',
    dailyUsd: 5,
    weeklyUsd: 25,
    monthlyUsd: 80,
    cpmUsd: 5,
    rotationMode: 'priority',
    active: true,
    recommendedSize: '1200×320px',
  },
  homepage_promo_section: {
    id: 'homepage_promo_section',
    surface: 'website',
    name: 'Homepage Promotional Section',
    description: 'Featured promotional slot between studio capabilities.',
    dailyUsd: 4,
    weeklyUsd: 20,
    monthlyUsd: 60,
    cpmUsd: 4,
    rotationMode: 'weighted',
    active: true,
    recommendedSize: '960×250px',
  },
  left_sidebar: {
    id: 'left_sidebar',
    surface: 'website',
    name: 'Left Sidebar Banner',
    description: 'Vertical banner on the left rail of content pages.',
    dailyUsd: 1.5,
    weeklyUsd: 7,
    monthlyUsd: 25,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '300×600px',
  },
  right_sidebar: {
    id: 'right_sidebar',
    surface: 'website',
    name: 'Right Sidebar Banner',
    description: 'Vertical banner on the right rail of content pages.',
    dailyUsd: 1.5,
    weeklyUsd: 7,
    monthlyUsd: 25,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '300×600px',
  },
  middle_content: {
    id: 'middle_content',
    surface: 'website',
    name: 'Middle Content Advertisement',
    description: 'Responsive mid-page unit between feature cards and templates.',
    dailyUsd: 2,
    weeklyUsd: 10,
    monthlyUsd: 35,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '970×250px',
  },
  between_products: {
    id: 'between_products',
    surface: 'website',
    name: 'Between Products / Templates',
    description: 'Native card slot placed inside template and showcase grids.',
    dailyUsd: 2.5,
    weeklyUsd: 12,
    monthlyUsd: 40,
    cpmUsd: 3,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '600×400px',
  },
  category_pages: {
    id: 'category_pages',
    surface: 'website',
    name: 'Category Pages Banner',
    description: 'Targeted banner inside filtered category views.',
    dailyUsd: 2,
    weeklyUsd: 10,
    monthlyUsd: 35,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '970×150px',
  },
  search_results: {
    id: 'search_results',
    surface: 'website',
    name: 'Search Results Sponsor',
    description: 'Sponsored listing above template or tool search results.',
    dailyUsd: 2.5,
    weeklyUsd: 12,
    monthlyUsd: 40,
    cpmUsd: 3,
    rotationMode: 'priority',
    active: true,
    recommendedSize: '728×90px',
  },
  footer_banner: {
    id: 'footer_banner',
    surface: 'website',
    name: 'Bottom Footer Banner',
    description: 'Full-width banner positioned cleanly above the website footer.',
    dailyUsd: 1.5,
    weeklyUsd: 7,
    monthlyUsd: 25,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '1200×120px',
  },
  popup_ad: {
    id: 'popup_ad',
    surface: 'website',
    name: 'Pop-up Advertisement',
    description: 'Dismissible modal promotion with frequency cap and entry delay.',
    dailyUsd: 4,
    weeklyUsd: 20,
    monthlyUsd: 60,
    cpmUsd: 5,
    rotationMode: 'priority',
    active: true,
    recommendedSize: '640×480px',
  },
  floating_ad: {
    id: 'floating_ad',
    surface: 'website',
    name: 'Floating Corner Ad',
    description: 'Compact corner card with instant minimize & close controls.',
    dailyUsd: 3,
    weeklyUsd: 14,
    monthlyUsd: 45,
    cpmUsd: 3,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '320×180px',
  },
  mobile_top_banner: {
    id: 'mobile_top_banner',
    surface: 'mobile',
    name: 'Mobile Top Banner',
    description: 'Sticky top banner across mobile and PWA views.',
    dailyUsd: 3,
    weeklyUsd: 15,
    monthlyUsd: 50,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '360×64px',
  },
  mobile_bottom_banner: {
    id: 'mobile_bottom_banner',
    surface: 'mobile',
    name: 'Mobile Bottom Banner',
    description: 'Responsive bottom banner for mobile screens.',
    dailyUsd: 2,
    weeklyUsd: 10,
    monthlyUsd: 35,
    cpmUsd: 2,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '360×64px',
  },
  mobile_in_feed: {
    id: 'mobile_in_feed',
    surface: 'mobile',
    name: 'Mobile In-Feed Ad',
    description: 'Inline card inside mobile feed and template lists.',
    dailyUsd: 3,
    weeklyUsd: 15,
    monthlyUsd: 50,
    cpmUsd: 3,
    rotationMode: 'weighted',
    active: true,
    recommendedSize: '400×300px',
  },
  mobile_fullscreen: {
    id: 'mobile_fullscreen',
    surface: 'mobile',
    name: 'Mobile Full-Screen Ad',
    description: 'Full-screen dismissible mobile showcase unit.',
    dailyUsd: 5,
    weeklyUsd: 30,
    monthlyUsd: 100,
    cpmUsd: 8,
    rotationMode: 'priority',
    active: true,
    recommendedSize: '1080×1920px',
  },
  mobile_video: {
    id: 'mobile_video',
    surface: 'mobile',
    name: 'Full-Screen Video Advertisement',
    description: 'High-impact video ad unit across web & mobile players.',
    dailyUsd: 5,
    weeklyUsd: 30,
    monthlyUsd: 100,
    cpmUsd: 8,
    rotationMode: 'priority',
    active: true,
    recommendedSize: '16:9 or 9:16 MP4',
  },
  mobile_sponsored: {
    id: 'mobile_sponsored',
    surface: 'mobile',
    name: 'Mobile Sponsored Content',
    description: 'Editorial sponsored card on mobile dashboards.',
    dailyUsd: 3,
    weeklyUsd: 15,
    monthlyUsd: 50,
    cpmUsd: 4,
    rotationMode: 'equal',
    active: true,
    recommendedSize: '600×315px',
  },
};

function createDefaultEmailTemplates(): Record<string, EmailTemplateRecord> {
  const now = new Date().toISOString();
  const defs: Array<Omit<EmailTemplateRecord, 'id' | 'updatedAt'>> = [
    {
      key: 'welcome',
      name: 'Welcome Email',
      subject: 'Welcome to {{company_name}} — Start Creating AI Ads',
      heading: 'Welcome to Advrt Verse AI, {{user_name}}',
      bodyHtml:
        '<p>Your creative studio account ({{user_email}}) is ready. Launch your first 60–180 second AI video commercial, product visual, or ad campaign anytime.</p>',
      ctaLabel: 'Open Studio',
      ctaUrlPlaceholder: '{{website_url}}',
      category: 'account',
    },
    {
      key: 'email_verification',
      name: 'Email Verification',
      subject: 'Verify your email address for {{company_name}}',
      heading: 'Confirm your email address',
      bodyHtml:
        '<p>Hello {{user_name}}, click the verification button below to verify your email address. This link expires in 30 minutes and can only be used once.</p>',
      ctaLabel: 'Verify Email Address',
      ctaUrlPlaceholder: '{{verification_link}}',
      category: 'account',
    },
    {
      key: 'password_reset',
      name: 'Password Reset',
      subject: 'Reset your {{company_name}} security access',
      heading: 'Security Reset Request',
      bodyHtml:
        '<p>Hello {{user_name}}, we received a request to reset your account credentials. If this was you, continue with the link below.</p>',
      ctaLabel: 'Reset Credentials',
      ctaUrlPlaceholder: '{{reset_password_link}}',
      category: 'account',
    },
    {
      key: 'account_activated',
      name: 'Account Activated',
      subject: 'Your {{company_name}} account is now active',
      heading: 'Account Verified & Active',
      bodyHtml:
        '<p>Hello {{user_name}}, your email is verified and your account is active across all Advrt Verse AI studios.</p>',
      ctaLabel: 'Go to Dashboard',
      ctaUrlPlaceholder: '{{website_url}}',
      category: 'account',
    },
    {
      key: 'payment_received',
      name: 'Payment Received',
      subject: 'Payment received — {{payment_amount}} {{currency}}',
      heading: 'Payment Confirmation',
      bodyHtml:
        '<p>Thank you, {{user_name}}. We received your payment of <strong>{{payment_amount}} {{currency}}</strong> for order <strong>{{order_number}}</strong>.</p>',
      ctaLabel: 'View Invoice',
      ctaUrlPlaceholder: '{{website_url}}',
      category: 'business',
    },
    {
      key: 'order_confirmation',
      name: 'Order Confirmation',
      subject: 'Order {{order_number}} confirmed — {{company_name}}',
      heading: 'Order Confirmed',
      bodyHtml:
        '<p>Hello {{user_name}}, order <strong>{{order_number}}</strong> totaling {{payment_amount}} {{currency}} has been recorded.</p>',
      ctaLabel: 'Track Order',
      ctaUrlPlaceholder: '{{website_url}}',
      category: 'business',
    },
    {
      key: 'invoice_email',
      name: 'Invoice Email',
      subject: 'Invoice {{invoice_number}} from {{company_name}}',
      heading: 'Billing Invoice {{invoice_number}}',
      bodyHtml:
        '<p>Summary for Invoice <strong>{{invoice_number}}</strong>: {{payment_amount}} {{currency}}. Contact {{support_email}} for billing assistance.</p>',
      ctaLabel: 'Open Billing',
      ctaUrlPlaceholder: '{{website_url}}',
      category: 'business',
    },
    {
      key: 'refund_notification',
      name: 'Refund Notification',
      subject: 'Refund processed for Invoice {{invoice_number}}',
      heading: 'Refund Issued',
      bodyHtml:
        '<p>Hello {{user_name}}, a refund of {{payment_amount}} {{currency}} has been processed for invoice {{invoice_number}}.</p>',
      category: 'business',
    },
    {
      key: 'subscription_renewal',
      name: 'Subscription Renewal',
      subject: 'Your {{company_name}} subscription has renewed',
      heading: 'Subscription Renewed',
      bodyHtml:
        '<p>Your monthly AI credit allocation has been refreshed. Amount billed: {{payment_amount}} {{currency}}.</p>',
      category: 'business',
    },
    {
      key: 'subscription_expiration',
      name: 'Subscription Expiration',
      subject: 'Your {{company_name}} subscription is expiring soon',
      heading: 'Action Required: Subscription Expiring',
      bodyHtml:
        '<p>Hello {{user_name}}, renew your plan to maintain priority rendering and 180s Full HD exports.</p>',
      ctaLabel: 'Manage Plan',
      ctaUrlPlaceholder: '{{website_url}}',
      category: 'business',
    },
    {
      key: 'promotional',
      name: 'Promotional Email',
      subject: 'New 60–180s AI Commercial Templates from {{company_name}}',
      heading: 'Launch High-Converting Video Ads Faster',
      bodyHtml:
        '<p>Hi {{user_name}}, explore our latest multi-scene commercial blueprints and seasonal ad credits.</p>',
      ctaLabel: 'Explore Studio',
      ctaUrlPlaceholder: '{{website_url}}',
      category: 'marketing',
    },
    {
      key: 'newsletter',
      name: 'Newsletter',
      subject: '{{company_name}} Monthly Growth & Creative Brief',
      heading: 'Advrt Verse AI Monthly Dispatch',
      bodyHtml:
        '<p>Hello {{user_name}}, discover new SEO optimization workflows, AI voiceovers, and advertiser placement insights.</p>',
      category: 'marketing',
    },
    {
      key: 'security_alert',
      name: 'Security Alert',
      subject: 'Security Notice for {{user_email}}',
      heading: 'Important Account Security Alert',
      bodyHtml:
        '<p>A new administrative or security event occurred for {{user_email}}. If you did not authorize this, contact {{support_email}} immediately.</p>',
      category: 'account',
    },
    {
      key: 'admin_notification',
      name: 'Admin Notification',
      subject: '[Admin Alert] Platform activity update — {{company_name}}',
      heading: 'Platform Administration Notification',
      bodyHtml:
        '<p>New platform event recorded for {{user_email}} ({{order_number}} · {{payment_amount}} {{currency}}). Review inside your private /admin console.</p>',
      category: 'admin',
    },
  ];
  const out: Record<string, EmailTemplateRecord> = {};
  for (const d of defs) {
    out[d.key] = { id: d.key, ...d, updatedAt: now };
  }
  return out;
}

function getDefaultState(): EnterpriseState {
  const now = new Date().toISOString();
  return {
    adminPasscodeHash: null,
    adminMembers: {
      [ADMIN_EMAIL.toLowerCase()]: {
        email: ADMIN_EMAIL.toLowerCase(),
        displayName: 'Primary Super Admin',
        role: 'SUPER_ADMIN',
        customPermissions: ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN,
        active: true,
        totpEnabled: false,
        totpSecret: generateTotpSecret(),
        createdAt: now,
      },
    },
    bannedUids: {},
    adPlacements: DEFAULT_PLACEMENTS,
    advertisers: {},
    adCampaigns: {},
    adCoupons: {
      LAUNCH20: { code: 'LAUNCH20', discountPercent: 20, active: true, maxUses: 500, usesCount: 0 },
    },
    adNetworks: {
      adsensePublisherId: '',
      adsenseEnabled: false,
      adManagerNetworkCode: '',
      adManagerEnabled: false,
      admobAppId: '',
      admobEnabled: false,
      separateDirectAds: true,
      enableTestAds: false,
    },
    seoProjects: {},
    emailVerifications: {},
    emailResendTimestamps: {},
    emailSubscribers: {},
    emailTemplates: createDefaultEmailTemplates(),
    emailCampaigns: {},
    emailLogs: [],
    emailSettings: {
      activeProvider: 'smtp',
      smtpHost: process.env.SMTP_HOST || '',
      smtpPort: Number(process.env.SMTP_PORT || 587),
      smtpSecure: false,
      smtpUser: process.env.SMTP_USER || '',
      senderEmail: process.env.SMTP_FROM_EMAIL || '',
      senderName: process.env.SMTP_FROM_NAME || 'Advrt Verse AI',
      replyToEmail: process.env.SMTP_FROM_EMAIL || '',
      tokenExpiryMinutes: 30,
      resendCooldownSeconds: 60,
      testedOk: false,
    },
    appReleases: {},
    downloadCounters: {
      android: 0,
      ios: 0,
      windows: 0,
      macos: 0,
      linux: 0,
      chromebook: 0,
      web: 0,
    },
    announcements: [],
    systemConfig: {
      platformName: 'Advrt Verse AI',
      etbExchangeRate: 125,
      taxRatePercent: 0,
      maintenanceMode: false,
      registrationEnabled: true,
      freeTrialCredits: 150,
      dailyCreditLimit: 5000,
      sessionTimeoutMinutes: 15,
      requireAdmin2FA: false,
      popupDelaySeconds: 12,
    },
    auditLogs: [],
  };
}

function loadEnterpriseState(): EnterpriseState {
  const defaults = getDefaultState();
  try {
    if (fs.existsSync(ENTERPRISE_DB_PATH)) {
      const raw = JSON.parse(fs.readFileSync(ENTERPRISE_DB_PATH, 'utf8')) as Partial<EnterpriseState>;
      return {
        ...defaults,
        ...raw,
        adPlacements: { ...defaults.adPlacements, ...(raw.adPlacements ?? {}) },
        adNetworks: { ...defaults.adNetworks, ...(raw.adNetworks ?? {}) },
        emailTemplates: { ...defaults.emailTemplates, ...(raw.emailTemplates ?? {}) },
        emailSettings: { ...defaults.emailSettings, ...(raw.emailSettings ?? {}) },
        systemConfig: { ...defaults.systemConfig, ...(raw.systemConfig ?? {}), requireAdmin2FA: false },
        adminMembers: { ...defaults.adminMembers, ...(raw.adminMembers ?? {}) },
        announcements: raw.announcements ?? [],
      };
    }
  } catch (err) {
    console.error('Failed to load enterprise store, using defaults:', err);
  }
  return defaults;
}

const estate: EnterpriseState = loadEnterpriseState();

export function persistEnterprise(): void {
  const tmp = `${ENTERPRISE_DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(estate, null, 2), 'utf8');
  fs.renameSync(tmp, ENTERPRISE_DB_PATH);
}

export function getEnterpriseState(): EnterpriseState {
  return estate;
}

export function appendEnterpriseAudit(
  actorEmail: string,
  actorRole: string,
  action: string,
  targetId: string,
  details: string
): void {
  estate.auditLogs.unshift({
    id: uuidv4(),
    actorEmail,
    actorRole,
    action,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  });
  if (estate.auditLogs.length > 500) {
    estate.auditLogs = estate.auditLogs.slice(0, 500);
  }
  persistEnterprise();
}

export function calculateAdCampaignPrice(params: {
  placementId: AdPlacementId;
  pricingModel: PricingModel;
  durationUnitCount: number;
  couponCode?: string;
}):
  | {
      ok: true;
      baseAmountUsd: number;
      discountUsd: number;
      taxUsd: number;
      totalAmountUsd: number;
      startDate: string;
      endDate: string;
      cpmBudgetUsd: number;
    }
  | { ok: false; error: string } {
  const placement = estate.adPlacements[params.placementId];
  if (!placement || !placement.active) {
    return { ok: false, error: 'Selected placement is unavailable or inactive.' };
  }
  const units = Math.max(1, Math.min(365, Math.round(Number(params.durationUnitCount || 1))));
  let base = 0;
  let daysDuration = 7;

  if (params.pricingModel === 'daily') {
    base = placement.dailyUsd * units;
    daysDuration = units;
  } else if (params.pricingModel === 'weekly') {
    base = placement.weeklyUsd * units;
    daysDuration = units * 7;
  } else if (params.pricingModel === 'monthly') {
    base = placement.monthlyUsd * units;
    daysDuration = units * 30;
  } else {
    const thousands = Math.max(5, units);
    base = placement.cpmUsd * thousands;
    daysDuration = 30;
  }

  let discountUsd = 0;
  if (params.couponCode) {
    const code = params.couponCode.trim().toUpperCase();
    const coupon = estate.adCoupons[code];
    if (coupon && coupon.active && coupon.usesCount < coupon.maxUses) {
      discountUsd = Math.round(((base * coupon.discountPercent) / 100) * 100) / 100;
    }
  }

  const afterDiscount = Math.max(0, base - discountUsd);
  const taxUsd = Math.round(((afterDiscount * estate.systemConfig.taxRatePercent) / 100) * 100) / 100;
  const totalAmountUsd = Math.round((afterDiscount + taxUsd) * 100) / 100;
  const start = new Date();
  const end = new Date(start.getTime() + daysDuration * 24 * 60 * 60 * 1000);

  return {
    ok: true,
    baseAmountUsd: Math.round(base * 100) / 100,
    discountUsd,
    taxUsd,
    totalAmountUsd,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    cpmBudgetUsd: params.pricingModel === 'cpm' ? totalAmountUsd : 0,
  };
}

export function sweepScheduledAndExpiredAds(): void {
  const nowMs = Date.now();
  let changed = false;
  for (const camp of Object.values(estate.adCampaigns)) {
    const startMs = new Date(camp.startDate).getTime();
    const endMs = new Date(camp.endDate).getTime();
    if ((camp.status === 'Approved' || camp.status === 'Scheduled') && startMs <= nowMs && endMs > nowMs) {
      camp.status = 'Active';
      camp.updatedAt = new Date().toISOString();
      changed = true;
    } else if (camp.status === 'Active' && endMs <= nowMs) {
      camp.status = 'Expired';
      camp.updatedAt = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) persistEnterprise();
}

export function getMemberEffectivePermissions(member: AdminMember): AdminPermission[] {
  if (member.role === 'SUPER_ADMIN') return ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN;
  return member.customPermissions && member.customPermissions.length > 0
    ? member.customPermissions
    : ROLE_DEFAULT_PERMISSIONS[member.role] || [];
}

export function getAdminRoleForEmail(email: string): AdminMember | undefined {
  return estate.adminMembers[email.toLowerCase()];
}

export function upsertAdminMember(member: AdminMember): void {
  estate.adminMembers[member.email.toLowerCase()] = member;
  persistEnterprise();
}

export function getRolesList(): AdminRole[] {
  return [
    'SUPER_ADMIN',
    'ADMIN',
    'SUPPORT_MANAGER',
    'FINANCE_MANAGER',
    'TECHNICAL_MANAGER',
    'SUPPORT_AGENT',
    'EMAIL_ADMIN',
  ];
}
