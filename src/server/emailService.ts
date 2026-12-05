import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { v4 as uuidv4 } from 'uuid';
import {
  EmailSubscriberRecord,
  getEnterpriseState,
  persistEnterprise,
} from './enterpriseStore.ts';

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function getAppBaseUrl(): string {
  const configured = process.env.APP_URL;
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return `http://localhost:${Number(process.env.PORT) || 3000}`;
}

export function renderEmailPlaceholders(
  templateText: string,
  variables: Record<string, string | undefined>,
  escapeValues = true
): string {
  const baseUrl = getAppBaseUrl();
  const state = getEnterpriseState();
  const defaults: Record<string, string> = {
    company_name: state.systemConfig.platformName || 'Advrt Verse AI',
    website_url: baseUrl,
    support_email: state.emailSettings.replyToEmail || state.emailSettings.senderEmail || 'support@advrtverse.ai',
    currency: 'USD',
  };
  const merged = { ...defaults, ...variables };
  return templateText.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_m, key: string) => {
    const val = merged[key] ?? '';
    return escapeValues ? escapeHtml(val) : val;
  });
}

export function buildBrandedHtmlEmail(params: {
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
}): string {
  const baseUrl = getAppBaseUrl();
  const ctaHtml =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin: 28px 0;">
          <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:linear-gradient(135deg,#f4b400 0%,#ffcf48 100%);color:#040c1e;font-weight:700;font-size:14px;padding:12px 24px;border-radius:10px;text-decoration:none;">
            ${escapeHtml(params.ctaLabel)}
          </a>
        </div>`
      : '';

  const unsubFooter = params.unsubscribeUrl
    ? `<p style="margin:12px 0 0 0;font-size:11px;color:#64748b;">
         Manage email preferences or <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#93c5fd;">unsubscribe</a> anytime.
       </p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#040c1e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#040c1e;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#071430;border:1px solid #1e293b;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#040c1e 0%,#0b2d6b 100%);padding:24px 32px;border-bottom:1px solid #1e293b;">
              <div style="font-size:20px;font-weight:800;color:#ffffff;letter-spacing:-0.02em;">
                Advrt Verse <span style="color:#f4b400;">AI</span>
              </div>
              <div style="font-size:11px;color:#93c5fd;margin-top:4px;letter-spacing:0.08em;text-transform:uppercase;">
                Create • Advertise • Grow
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px 0;font-size:22px;font-weight:700;color:#ffffff;line-height:1.3;">
                ${escapeHtml(params.heading)}
              </h1>
              <div style="font-size:15px;line-height:1.65;color:#cbd5e1;">
                ${params.bodyHtml}
              </div>
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background-color:#030816;border-top:1px solid #1e293b;font-size:12px;color:#64748b;">
              <p style="margin:0;">
                © ${new Date().getFullYear()} Advrt Verse AI · <a href="${escapeHtml(baseUrl)}" style="color:#93c5fd;text-decoration:none;">${escapeHtml(baseUrl)}</a>
              </p>
              ${unsubFooter}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function getProviderConfigurationStatus(): {
  configured: boolean;
  provider: string;
  reason?: string;
} {
  const settings = getEnterpriseState().emailSettings;
  const p = settings.activeProvider;
  const sender = settings.senderEmail || process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER;

  if (p === 'resend') {
    if (!process.env.RESEND_API_KEY) {
      return { configured: false, provider: 'resend', reason: 'RESEND_API_KEY is not configured in server secrets.' };
    }
    if (!sender) {
      return { configured: false, provider: 'resend', reason: 'Sender email address is not configured.' };
    }
    return { configured: true, provider: 'resend' };
  }

  if (p === 'sendgrid') {
    if (!process.env.SENDGRID_API_KEY) {
      return { configured: false, provider: 'sendgrid', reason: 'SENDGRID_API_KEY is not configured in server secrets.' };
    }
    if (!sender) {
      return { configured: false, provider: 'sendgrid', reason: 'Sender email address is not configured.' };
    }
    return { configured: true, provider: 'sendgrid' };
  }

  if (p === 'brevo') {
    if (!process.env.BREVO_API_KEY) {
      return { configured: false, provider: 'brevo', reason: 'BREVO_API_KEY is not configured in server secrets.' };
    }
    if (!sender) {
      return { configured: false, provider: 'brevo', reason: 'Sender email address is not configured.' };
    }
    return { configured: true, provider: 'brevo' };
  }

  // SMTP / Gmail / Mailgun SMTP / SES SMTP
  const host = settings.smtpHost || process.env.SMTP_HOST;
  const user = settings.smtpUser || process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return {
      configured: false,
      provider: p,
      reason: 'SMTP credentials missing. Set SMTP_HOST, SMTP_USER, and SMTP_PASS (or Resend/SendGrid/Brevo API key) in environment secrets.',
    };
  }
  return { configured: true, provider: p };
}

export async function dispatchTransactionalEmail(params: {
  toEmail: string;
  subject: string;
  html: string;
  textFallback?: string;
  templateKey: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const state = getEnterpriseState();
  const settings = state.emailSettings;
  const status = getProviderConfigurationStatus();

  if (!status.configured) {
    state.emailLogs.unshift({
      id: uuidv4(),
      toEmail: params.toEmail,
      subject: params.subject,
      templateKey: params.templateKey,
      provider: status.provider,
      status: 'failed',
      errorMessage: status.reason || 'Email provider not configured.',
      createdAt: new Date().toISOString(),
    });
    if (state.emailLogs.length > 500) state.emailLogs = state.emailLogs.slice(0, 500);
    persistEnterprise();
    return { ok: false, error: status.reason || 'Email provider not configured.' };
  }

  const fromEmail = settings.senderEmail || process.env.SMTP_FROM_EMAIL || settings.smtpUser || process.env.SMTP_USER || '';
  const fromName = settings.senderName || process.env.SMTP_FROM_NAME || 'Advrt Verse AI';
  const fromFormatted = `${fromName} <${fromEmail}>`;

  try {
    let messageId = '';

    if (settings.activeProvider === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromFormatted,
          to: [params.toEmail],
          reply_to: settings.replyToEmail || fromEmail,
          subject: params.subject,
          html: params.html,
          text: params.textFallback,
        }),
      });
      const body = (await res.json()) as { id?: string; message?: string };
      if (!res.ok) {
        throw new Error(body.message || `Resend error (${res.status})`);
      }
      messageId = body.id || `resend_${Date.now()}`;
    } else if (settings.activeProvider === 'sendgrid') {
      const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.toEmail }] }],
          from: { email: fromEmail, name: fromName },
          reply_to: { email: settings.replyToEmail || fromEmail },
          subject: params.subject,
          content: [{ type: 'text/html', value: params.html }],
        }),
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`SendGrid error (${res.status}): ${txt}`);
      }
      messageId = res.headers.get('x-message-id') || `sg_${Date.now()}`;
    } else if (settings.activeProvider === 'brevo') {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': String(process.env.BREVO_API_KEY),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: params.toEmail }],
          replyTo: { email: settings.replyToEmail || fromEmail },
          subject: params.subject,
          htmlContent: params.html,
        }),
      });
      const body = (await res.json()) as { messageId?: string; message?: string };
      if (!res.ok) {
        throw new Error(body.message || `Brevo error (${res.status})`);
      }
      messageId = body.messageId || `brevo_${Date.now()}`;
    } else {
      const transporter = nodemailer.createTransport({
        host: settings.smtpHost || process.env.SMTP_HOST,
        port: settings.smtpPort || Number(process.env.SMTP_PORT || 587),
        secure: Boolean(settings.smtpSecure),
        auth: {
          user: settings.smtpUser || process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      const info = await transporter.sendMail({
        from: fromFormatted,
        to: params.toEmail,
        replyTo: settings.replyToEmail || fromEmail,
        subject: params.subject,
        html: params.html,
        text: params.textFallback,
      });
      messageId = info.messageId || `smtp_${Date.now()}`;
    }

    state.emailLogs.unshift({
      id: uuidv4(),
      toEmail: params.toEmail,
      subject: params.subject,
      templateKey: params.templateKey,
      provider: settings.activeProvider,
      status: 'delivered',
      providerMessageId: messageId,
      createdAt: new Date().toISOString(),
    });
    if (state.emailLogs.length > 500) state.emailLogs = state.emailLogs.slice(0, 500);
    persistEnterprise();
    return { ok: true, messageId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP/API dispatch failed';
    state.emailLogs.unshift({
      id: uuidv4(),
      toEmail: params.toEmail,
      subject: params.subject,
      templateKey: params.templateKey,
      provider: settings.activeProvider,
      status: 'failed',
      errorMessage: msg,
      createdAt: new Date().toISOString(),
    });
    if (state.emailLogs.length > 500) state.emailLogs = state.emailLogs.slice(0, 500);
    persistEnterprise();
    return { ok: false, error: msg };
  }
}

export async function testSmtpConnection(): Promise<{ ok: true } | { ok: false; error: string }> {
  const state = getEnterpriseState();
  const status = getProviderConfigurationStatus();
  if (!status.configured) {
    return { ok: false, error: status.reason || 'Provider not configured.' };
  }
  if (
    state.emailSettings.activeProvider === 'resend' ||
    state.emailSettings.activeProvider === 'sendgrid' ||
    state.emailSettings.activeProvider === 'brevo'
  ) {
    state.emailSettings.testedOk = true;
    state.emailSettings.lastTestedAt = new Date().toISOString();
    persistEnterprise();
    return { ok: true };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: state.emailSettings.smtpHost || process.env.SMTP_HOST,
      port: state.emailSettings.smtpPort || Number(process.env.SMTP_PORT || 587),
      secure: Boolean(state.emailSettings.smtpSecure),
      auth: {
        user: state.emailSettings.smtpUser || process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    await transporter.verify();
    state.emailSettings.testedOk = true;
    state.emailSettings.lastTestedAt = new Date().toISOString();
    persistEnterprise();
    return { ok: true };
  } catch (err) {
    state.emailSettings.testedOk = false;
    persistEnterprise();
    return { ok: false, error: err instanceof Error ? err.message : 'SMTP verification failed.' };
  }
}

export function ensureSubscriberRecord(params: {
  userId: string;
  email: string;
  name: string;
  consentedMarketing?: boolean;
  emailVerified?: boolean;
}): EmailSubscriberRecord {
  const state = getEnterpriseState();
  const key = params.email.toLowerCase();
  const existing = state.emailSubscribers[key];
  if (existing) {
    if (typeof params.consentedMarketing === 'boolean') {
      existing.consentedMarketing = params.consentedMarketing;
      if (params.consentedMarketing) existing.unsubscribed = false;
    }
    if (params.emailVerified && !existing.emailVerified) {
      existing.emailVerified = true;
      existing.verifiedAt = new Date().toISOString();
    }
    persistEnterprise();
    return existing;
  }

  const created: EmailSubscriberRecord = {
    id: params.userId,
    email: key,
    name: params.name || key.split('@')[0],
    consentedMarketing: Boolean(params.consentedMarketing),
    emailVerified: Boolean(params.emailVerified),
    verifiedAt: params.emailVerified ? new Date().toISOString() : undefined,
    unsubscribed: false,
    unsubscribeToken: crypto.randomBytes(24).toString('hex'),
    bounced: false,
    createdAt: new Date().toISOString(),
  };
  state.emailSubscribers[key] = created;
  persistEnterprise();
  return created;
}

export async function issueAndSendVerificationEmail(params: {
  userId: string;
  email: string;
  displayName: string;
}): Promise<{ ok: true; expiresInMinutes: number } | { ok: false; error: string; retryAfterSeconds?: number }> {
  const state = getEnterpriseState();
  const normalizedEmail = params.email.toLowerCase();
  const cooldownMs = Math.max(30, state.emailSettings.resendCooldownSeconds || 60) * 1000;
  const lastSentAt = state.emailResendTimestamps[normalizedEmail] || 0;
  const elapsed = Date.now() - lastSentAt;
  if (elapsed < cooldownMs) {
    return {
      ok: false,
      error: `Please wait ${Math.ceil((cooldownMs - elapsed) / 1000)} seconds before requesting another verification email.`,
      retryAfterSeconds: Math.ceil((cooldownMs - elapsed) / 1000),
    };
  }

  const subscriber = ensureSubscriberRecord({
    userId: params.userId,
    email: normalizedEmail,
    name: params.displayName,
  });

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const expiryMinutes = Math.max(10, Math.min(120, state.emailSettings.tokenExpiryMinutes || 30));

  // Invalidate prior unused tokens for this user
  for (const rec of Object.values(state.emailVerifications)) {
    if (rec.email === normalizedEmail && !rec.used) {
      rec.used = true;
    }
  }

  state.emailVerifications[tokenHash] = {
    tokenHash,
    userId: params.userId,
    email: normalizedEmail,
    displayName: params.displayName,
    expiresAtMs: Date.now() + expiryMinutes * 60 * 1000,
    used: false,
    createdAt: new Date().toISOString(),
  };

  const baseUrl = getAppBaseUrl();
  const verifyLink = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const unsubscribeUrl = `${baseUrl}/unsubscribe?token=${encodeURIComponent(subscriber.unsubscribeToken)}`;
  const tmpl = state.emailTemplates.email_verification;

  const subject = renderEmailPlaceholders(
    tmpl?.subject || 'Verify your email address for {{company_name}}',
    { user_name: params.displayName, user_email: normalizedEmail },
    false
  );
  const heading = renderEmailPlaceholders(
    tmpl?.heading || 'Confirm your email address',
    { user_name: params.displayName, user_email: normalizedEmail },
    false
  );
  const bodyHtml = renderEmailPlaceholders(
    tmpl?.bodyHtml || '<p>Click below to verify your email address.</p>',
    {
      user_name: params.displayName,
      user_email: normalizedEmail,
      verification_link: verifyLink,
    },
    true
  );

  const html = buildBrandedHtmlEmail({
    heading,
    bodyHtml,
    ctaLabel: tmpl?.ctaLabel || 'Verify Email Address',
    ctaUrl: verifyLink,
    unsubscribeUrl,
  });

  state.emailResendTimestamps[normalizedEmail] = Date.now();
  persistEnterprise();

  const dispatched = await dispatchTransactionalEmail({
    toEmail: normalizedEmail,
    subject,
    html,
    textFallback: `Verify your Advrt Verse AI email by visiting: ${verifyLink}`,
    templateKey: 'email_verification',
  });

  if (!dispatched.ok) {
    return { ok: false, error: dispatched.error };
  }

  return { ok: true, expiresInMinutes: expiryMinutes };
}

export function redeemVerificationToken(rawToken: string):
  | { ok: true; email: string; displayName: string; verifiedAt: string }
  | { ok: false; error: string } {
  const clean = rawToken.trim();
  if (!/^[a-f0-9]{64}$/i.test(clean)) {
    return { ok: false, error: 'Invalid verification token format.' };
  }
  const state = getEnterpriseState();
  const hash = sha256Hex(clean);
  const rec = state.emailVerifications[hash];
  if (!rec) {
    return { ok: false, error: 'Verification link not found or already purged.' };
  }
  if (rec.used) {
    return { ok: false, error: 'This verification link has already been used.' };
  }
  if (Date.now() > rec.expiresAtMs) {
    return { ok: false, error: 'This verification link has expired. Please request a new one.' };
  }

  rec.used = true;
  const verifiedAt = new Date().toISOString();
  const sub = state.emailSubscribers[rec.email.toLowerCase()];
  if (sub) {
    sub.emailVerified = true;
    sub.verifiedAt = verifiedAt;
  } else {
    state.emailSubscribers[rec.email.toLowerCase()] = {
      id: rec.userId,
      email: rec.email.toLowerCase(),
      name: rec.displayName,
      consentedMarketing: false,
      emailVerified: true,
      verifiedAt,
      unsubscribed: false,
      unsubscribeToken: crypto.randomBytes(24).toString('hex'),
      bounced: false,
      createdAt: verifiedAt,
    };
  }
  persistEnterprise();
  return { ok: true, email: rec.email, displayName: rec.displayName, verifiedAt };
}
