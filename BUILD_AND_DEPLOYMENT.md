# Advrt Verse AI — Production Build & Deployment Guide

## 1. Environment Variables (Configure via Secrets / `.env`)
- `GEMINI_API_KEY`: Required for AI Video Studio (60–180s), Image Studio, Script Writer, Voiceover TTS, Lyria Music, and SEO AI tools.
- `APP_URL`: Public HTTPS origin URL (used for verification links, QR codes, and canonical SEO URLs).
- `ADMIN_PASSCODE`: Recommended strong passcode (8+ chars) for `/admin`. If unset on first run, the Super Admin (`sevenjoel326@gmail.com`) sets and claims the passcode via `scrypt` hashing in `/admin`.
- **Email Provider Secrets** (configure SMTP or API provider):
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`
  - OR `RESEND_API_KEY`, `SENDGRID_API_KEY`, `BREVO_API_KEY`
- **Billing Webhook Secret**:
  - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`

## 2. DNS Authentication Records for Transactional Email Deliverability
Configure these DNS records on your domain before sending production verification or marketing emails:
- **SPF**: `v=spf1 include:_spf.yourprovider.com ~all`
- **DKIM**: Add the `TXT` public key selector provided by Gmail / Resend / SendGrid / Brevo (`default._domainkey.yourdomain.com`).
- **DMARC**: Add `_dmarc.yourdomain.com` `TXT`: `v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.com; pct=100`

## 3. Private Administration Access (`/admin`)
- Regular workspace navigation has zero admin links or UI.
- Authorized administrators navigate directly to `/admin`.
- Requires: (1) Google Sign-In with an active admin role email (`sevenjoel326@gmail.com` by default), (2) Administrator Passcode verification, and (3) TOTP 6-digit 2FA Authenticator code (QR enrollment shown on first login).
- Sessions expire automatically after **15 minutes** of inactivity.

## 4. Packaging Native Android / iOS / Desktop Builds
1. Build web assets: `npm run build`
2. **Android APK/AAB (Capacitor)**:
   - Install `@capacitor/core @capacitor/cli @capacitor/android`
   - Run `npx cap add android && npx cap sync android`
   - Build signed APK/AAB inside Android Studio (`Build > Generate Signed Bundle / APK`) and upload via `/admin > App Releases & QR` so `/download` automatically exposes SHA-256 verified downloads.
3. **iOS (Capacitor)**:
   - Run `npx cap add ios && npx cap sync ios` on macOS Xcode, archive to TestFlight / App Store, and register the App Store URL inside `/admin > App Releases & QR`.
4. **Desktop (Tauri or Electron)**:
   - Point desktop wrapper `frontendDist` / `loadURL` to `dist/` or your hosted HTTPS `APP_URL`, code-sign `.exe` / `.msix` / `.dmg` / `.AppImage` / `.deb`, and upload through `/admin > App Releases & QR`.
