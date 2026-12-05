import React, { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  Film,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { AdvrtLogo } from '../AdvrtLogo.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { uploadMediaFile } from '../../lib/api.ts';

type AdminTab =
  | 'overview'
  | 'users'
  | 'projects'
  | 'ads'
  | 'email'
  | 'releases'
  | 'settings'
  | 'roles'
  | 'audit';

interface AdminStatusResponse {
  eligible: boolean;
  passcodeConfigured: boolean;
  totpEnabled: boolean;
  role: string | null;
  sessionTimeoutMinutes: number;
}

interface AdminLoginResponse {
  sessionToken: string;
  role: string;
  permissions: string[];
  twoFactorVerified: boolean;
  totpNeedsEnrollment: boolean;
  totpQrDataUrl?: string;
  totpManualSecret?: string;
}

const SESSION_STORAGE_KEY = 'advrt_private_admin_session';

export function PrivateAdminPortal({ onExit }: { onExit: () => void }) {
  const { user, signInWithGoogle, logout } = useAuth();

  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [sessionToken, setSessionToken] = useState<string>(() => sessionStorage.getItem(SESSION_STORAGE_KEY) || '');
  const [twoFactorVerified, setTwoFactorVerified] = useState(false);
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string | undefined>(undefined);
  const [totpManualSecret, setTotpManualSecret] = useState<string | undefined>(undefined);
  const [role, setRole] = useState<string>('SUPER_ADMIN');
  const [permissions, setPermissions] = useState<string[]>([]);

  // Login Gate Inputs
  const [passcode, setPasscode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  // Dashboard UI State
  const [lightMode, setLightMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [globalSearch, setGlobalSearch] = useState('');

  // Data States
  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [adsState, setAdsState] = useState<Record<string, any> | null>(null);
  const [emailState, setEmailState] = useState<Record<string, any> | null>(null);
  const [releasesState, setReleasesState] = useState<Record<string, any> | null>(null);
  const [rolesState, setRolesState] = useState<Record<string, any> | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, any>>>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Sub-forms
  const [creditReason, setCreditReason] = useState('Manual billing adjustment');
  const [newAdTitle, setNewAdTitle] = useState('');
  const [newAdPlacement, setNewAdPlacement] = useState('homepage_hero_banner');
  const [newAdTarget, setNewAdTarget] = useState('https://advrtverse.ai');
  const [newAdMedia, setNewAdMedia] = useState('');
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponPct, setNewCouponPct] = useState(20);

  const [testEmailAddr, setTestEmailAddr] = useState('');
  const [testEmailTmpl, setTestEmailTmpl] = useState('welcome');
  const [campaignName, setCampaignName] = useState('');
  const [campaignSubject, setCampaignSubject] = useState('');
  const [campaignBody, setCampaignBody] = useState('<p>Hello {{user_name}}, check out our new 60–180s AI ad templates.</p>');

  const [relPlatform, setRelPlatform] = useState('android');
  const [relPackage, setRelPackage] = useState('apk');
  const [relVersion, setRelVersion] = useState('1.0.0');
  const [relMinOs, setRelMinOs] = useState('Android 9+');
  const [relFile, setRelFile] = useState<File | null>(null);
  const [relStoreUrl, setRelStoreUrl] = useState('');

  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');

  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('SUPPORT_MANAGER');

  const idleTimerRef = useRef<number | null>(null);

  const adminFetch = async <T = any>(url: string, options: RequestInit = {}): Promise<T> => {
    if (!user) throw new Error('Not signed in');
    const idToken = await user.getIdToken();
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${idToken}`);
    if (sessionToken) headers.set('x-admin-session', sessionToken);
    if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && sessionToken) {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      setSessionToken('');
      setTwoFactorVerified(false);
    }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data as T;
  };

  // Check admin eligibility
  useEffect(() => {
    if (!user) {
      setStatus(null);
      setCheckingStatus(false);
      return;
    }
    setCheckingStatus(true);
    void adminFetch<AdminStatusResponse>('/api/private-admin/status')
      .then(setStatus)
      .catch(() => setStatus({ eligible: false, passcodeConfigured: true, totpEnabled: true, role: null, sessionTimeoutMinutes: 15 }))
      .finally(() => setCheckingStatus(false));
  }, [user]);

  // 15-minute Idle Session Timeout
  useEffect(() => {
    if (!sessionToken || !twoFactorVerified) return;
    const resetTimer = () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
        setSessionToken('');
        setTwoFactorVerified(false);
        setAuthErr('Session locked automatically after 15 minutes of inactivity.');
      }, 15 * 60 * 1000);
    };
    resetTimer();
    window.addEventListener('mousemove', resetTimer);
    window.addEventListener('keydown', resetTimer);
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      window.removeEventListener('mousemove', resetTimer);
      window.removeEventListener('keydown', resetTimer);
    };
  }, [sessionToken, twoFactorVerified]);

  const loadAllAdminData = async () => {
    if (!sessionToken || !twoFactorVerified) return;
    setLoadingData(true);
    setActionErr(null);
    try {
      const ov = await adminFetch<Record<string, any>>('/api/private-admin/overview');
      setOverview(ov);
      setRole(ov.adminSession?.role || role);
      setPermissions(ov.adminSession?.permissions || []);

      const perms: string[] = ov.adminSession?.permissions || [];
      const has = (p: string) => ov.adminSession?.role === 'SUPER_ADMIN' || perms.includes(p);

      await Promise.all([
        has('ads:manage') ? adminFetch('/api/private-admin/ads').then(setAdsState).catch(() => {}) : Promise.resolve(),
        has('email:manage') ? adminFetch('/api/private-admin/email/state').then(setEmailState).catch(() => {}) : Promise.resolve(),
        has('downloads:manage') ? adminFetch('/api/private-admin/releases').then(setReleasesState).catch(() => {}) : Promise.resolve(),
        has('roles:manage') ? adminFetch('/api/private-admin/roles').then(setRolesState).catch(() => {}) : Promise.resolve(),
        has('audit:read') ? adminFetch<{ logs: any[] }>('/api/private-admin/audit-logs').then((d) => setAuditLogs(d.logs || [])).catch(() => {}) : Promise.resolve(),
      ]);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : 'Unable to refresh admin console.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (sessionToken && twoFactorVerified) {
      void loadAllAdminData();
    }
  }, [sessionToken, twoFactorVerified]);

  // Verify existing session token on mount if present
  useEffect(() => {
    if (user && sessionToken && !twoFactorVerified) {
      void adminFetch('/api/private-admin/overview')
        .then((ov) => {
          setTwoFactorVerified(true);
          setOverview(ov);
          setRole(ov.adminSession?.role || 'SUPER_ADMIN');
          setPermissions(ov.adminSession?.permissions || []);
        })
        .catch(() => {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
          setSessionToken('');
        });
    }
  }, [user]);

  const handlePasscodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    try {
      const res = await adminFetch<AdminLoginResponse>('/api/private-admin/login', {
        method: 'POST',
        body: JSON.stringify({ passcode, totpCode }),
      });
      sessionStorage.setItem(SESSION_STORAGE_KEY, res.sessionToken);
      setSessionToken(res.sessionToken);
      setRole(res.role);
      setPermissions(res.permissions);
      setTwoFactorVerified(res.twoFactorVerified);
      setTotpQrDataUrl(res.totpQrDataUrl);
      setTotpManualSecret(res.totpManualSecret);
      setPasscode('');
      setTotpCode('');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    try {
      const res = await adminFetch<{ ok: boolean; role: string; permissions: string[] }>(
        '/api/private-admin/verify-2fa',
        {
          method: 'POST',
          body: JSON.stringify({ code: totpCode }),
        }
      );
      setTwoFactorVerified(true);
      setRole(res.role);
      setPermissions(res.permissions);
      setTotpQrDataUrl(undefined);
      setTotpManualSecret(undefined);
      setTotpCode('');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Invalid 2FA verification code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogout = async () => {
    try {
      await adminFetch('/api/private-admin/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setSessionToken('');
    setTwoFactorVerified(false);
  };

  const hasPerm = (p: string) => role === 'SUPER_ADMIN' || permissions.includes(p);

  const exportCsvReport = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  };

  const exportOverviewPdf = () => {
    if (!overview) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Advrt Verse AI — Executive Operations Report', 16, 20);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toISOString()} by ${overview.adminSession?.email}`, 16, 30);
    const m = overview.metrics || {};
    const lines = [
      `Total Users: ${m.totalUsers ?? 0}`,
      `Total Video Jobs: ${m.totalJobs ?? 0} (Completed: ${m.completedJobs ?? 0}, Failed: ${m.failedJobs ?? 0})`,
      `Subscription Revenue: $${m.totalRevenueUsd ?? 0}`,
      `Advertising Revenue: $${m.adRevenueUsd ?? 0}`,
      `Combined Revenue: $${m.combinedRevenueUsd ?? 0}`,
      `Active Ad Campaigns: ${m.activeAdCampaigns ?? 0} (Pending Approval: ${m.pendingAdApprovals ?? 0})`,
      `Total Impressions: ${m.totalAdImpressions ?? 0} | Clicks: ${m.totalAdClicks ?? 0}`,
      `Email Subscribers: ${m.emailSubscribersCount ?? 0} | Delivered: ${m.deliveredEmails ?? 0}`,
      `App Releases Downloads: ${m.totalDownloads ?? 0}`,
    ];
    let y = 44;
    for (const l of lines) {
      doc.text(l, 16, y);
      y += 9;
    }
    doc.save(`advrt-executive-report-${Date.now()}.pdf`);
  };

  const filteredUsers = useMemo(() => {
    const list: any[] = overview?.accounts || [];
    if (!globalSearch.trim()) return list;
    const q = globalSearch.toLowerCase();
    return list.filter(
      (u) =>
        (u.email || '').toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.uid || '').toLowerCase().includes(q)
    );
  }, [overview, globalSearch]);

  // -------------------------------------------------------------------------
  // PRIVATE SECURITY GATE (Non-Admin / Unauthenticated / 2FA Screens)
  // -------------------------------------------------------------------------
  if (checkingStatus) {
    return (
      <div className="min-h-screen bg-[#040C1E] text-white flex flex-col items-center justify-center gap-4 p-6">
        <Loader2 className="w-8 h-8 text-[#F4B400] animate-spin" />
        <p className="text-sm text-slate-400">Verifying private administrative security channel...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#040C1E] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full glass-surface rounded-2xl p-8 space-y-5 text-center border border-[#F4B400]/25">
          <Lock className="w-10 h-10 text-[#F4B400] mx-auto" />
          <h1 className="font-display text-2xl font-bold">Private Operations Portal</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Restricted access. Sign in with an authorized administrator Google identity to proceed to passcode & 2FA verification.
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="btn-gold w-full py-3 rounded-xl text-sm font-bold cursor-pointer"
          >
            Sign In with Authorized Admin Google Account
          </button>
          <button
            type="button"
            onClick={onExit}
            className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            Return to Public Website
          </button>
        </div>
      </div>
    );
  }

  if (!status?.eligible) {
    return (
      <div className="min-h-screen bg-[#040C1E] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full glass-surface rounded-2xl p-8 space-y-5 text-center border border-red-500/30">
          <Shield className="w-10 h-10 text-red-400 mx-auto" />
          <h1 className="font-display text-xl font-bold">Access Restricted</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Signed in as <strong>{user.email}</strong>. This portal is strictly reserved for authorized Advrt Verse AI platform administrators.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onExit}
              className="btn-gold flex-1 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              Return Home
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
            >
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!sessionToken || !twoFactorVerified) {
    return (
      <div className="min-h-screen bg-[#040C1E] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full glass-surface rounded-2xl p-8 space-y-6 border border-[#F4B400]/30">
          <div className="flex items-center justify-between">
            <AdvrtLogo size="sm" showWordmark showTagline={false} />
            <span className="px-2.5 py-1 rounded-lg bg-[#F4B400]/15 text-[#F4B400] text-[10px] font-bold uppercase">
              {status.role}
            </span>
          </div>

          {authErr && (
            <div className="rounded-xl bg-red-500/15 border border-red-500/40 p-3 text-xs text-red-200">
              {authErr}
            </div>
          )}

          {!sessionToken ? (
            <form onSubmit={handlePasscodeLogin} className="space-y-4">
              <div>
                <h1 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#F4B400]" />
                  {status.passcodeConfigured ? 'Admin Security Verification' : 'Initial Super Admin Setup'}
                </h1>
                <p className="text-xs text-slate-400 mt-1">
                  {status.passcodeConfigured
                    ? `Verified identity: ${user.email}. Enter your Administrator Passcode.`
                    : 'First-run setup: create a strong Administrator Passcode (8+ characters) to lock this private portal.'}
                </p>
              </div>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-300">Administrator Passcode</span>
                <input
                  type="password"
                  required
                  minLength={status.passcodeConfigured ? 4 : 8}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter admin passcode"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                />
              </label>
              {status.totpEnabled && (
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">Authenticator 2FA Code (6 digits)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="000000"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white font-mono-num tracking-widest"
                  />
                </label>
              )}
              <button
                type="submit"
                disabled={authBusy}
                className="btn-gold w-full py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                {status.passcodeConfigured ? 'Unlock Admin Session' : 'Set Passcode & Continue'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerify2fa} className="space-y-4">
              <div>
                <h1 className="font-display text-xl font-bold text-white">Two-Factor Authentication (2FA)</h1>
                <p className="text-xs text-slate-400 mt-1">
                  {totpQrDataUrl
                    ? 'Scan this QR code in Google Authenticator, Authy, or 1Password, then enter the 6-digit code below.'
                    : 'Enter the current 6-digit code from your authenticator app.'}
                </p>
              </div>
              {totpQrDataUrl && (
                <div className="rounded-xl bg-white p-4 text-center space-y-2">
                  <img src={totpQrDataUrl} alt="2FA TOTP QR Code" className="w-44 h-44 mx-auto" />
                  {totpManualSecret && (
                    <p className="text-[11px] font-mono-num text-slate-700 break-all">
                      Secret: {totpManualSecret}
                    </p>
                  )}
                </div>
              )}
              <input
                type="text"
                required
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="6-digit code"
                className="w-full px-3.5 py-3 rounded-xl bg-[#040C1E] border border-white/15 text-center text-lg font-mono-num tracking-[0.4em] text-white"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="btn-gold w-full py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                {authBusy ? 'Verifying...' : 'Verify & Open Dashboard'}
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={onExit}
            className="w-full text-center text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            Return to Homepage
          </button>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // AUTHENTICATED PRIVATE ADMIN WORKSPACE
  // -------------------------------------------------------------------------
  const sidebarItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; perm: string }> = [
    { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard, perm: 'overview:read' },
    { id: 'users', label: 'Users & Credits', icon: Users, perm: 'users:manage' },
    { id: 'projects', label: 'AI Video Jobs', icon: Film, perm: 'projects:manage' },
    { id: 'ads', label: 'Ads & Placements', icon: Megaphone, perm: 'ads:manage' },
    { id: 'email', label: 'Email Suite', icon: Mail, perm: 'email:manage' },
    { id: 'releases', label: 'App Releases & QR', icon: Smartphone, perm: 'downloads:manage' },
    { id: 'settings', label: 'System & Support', icon: Settings, perm: 'settings:manage' },
    { id: 'roles', label: 'RBAC & 2FA Team', icon: UserCheck, perm: 'roles:manage' },
    { id: 'audit', label: 'Audit Logs', icon: Activity, perm: 'audit:read' },
  ];

  const visibleNav = sidebarItems.filter((item) => hasPerm(item.perm));

  return (
    <div className={`min-h-screen flex ${lightMode ? 'admin-light-theme bg-slate-100 text-slate-900' : 'bg-[#040C1E] text-white'}`}>
      {/* Collapsible Sidebar */}
      <aside
        className={`${
          sidebarCollapsed ? 'w-16' : 'w-64'
        } shrink-0 border-r ${
          lightMode ? 'bg-white border-slate-200' : 'bg-[#06122E] border-white/10'
        } flex flex-col sticky top-0 h-screen transition-all duration-200`}
      >
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="font-display font-bold text-sm truncate">Advrt Admin</p>
              <p className="text-[10px] text-[#F4B400] font-bold uppercase truncate">{role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((s) => !s)}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 cursor-pointer"
            title="Toggle Sidebar"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {visibleNav.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setActionMsg(null);
                  setActionErr(null);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F4B400] text-[#040C1E] font-bold'
                    : lightMode
                    ? 'text-slate-600 hover:bg-slate-100'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => setLightMode((m) => !m)}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold cursor-pointer"
          >
            {lightMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-[#F4B400]" />}
            {!sidebarCollapsed && (lightMode ? 'Dark Mode' : 'Light Mode')}
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-400 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {!sidebarCollapsed && 'Lock Portal'}
          </button>
        </div>
      </aside>

      {/* Main Operations Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className={`sticky top-0 z-30 border-b px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 ${
            lightMode ? 'bg-white/95 border-slate-200' : 'bg-[#040C1E]/95 border-white/10'
          } backdrop-blur-md`}
        >
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search users, campaigns, logs..."
              className={`w-full px-3 py-1.5 rounded-lg text-xs border ${
                lightMode ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#071636] border-white/15 text-white'
              }`}
            />
          </div>
          <div className="flex items-center gap-2.5">
            {hasPerm('reports:export') && (
              <button
                type="button"
                onClick={exportOverviewPdf}
                className="px-3 py-1.5 rounded-lg bg-[#F4B400]/20 text-[#F4B400] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> PDF Report
              </button>
            )}
            <button
              type="button"
              onClick={loadAllAdminData}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold cursor-pointer"
            >
              Public Site
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {actionMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs text-emerald-300">
              {actionMsg}
            </div>
          )}
          {actionErr && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/15 p-3.5 text-xs text-red-300">
              {actionErr}
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                {[
                  ['Total Users', overview.metrics.totalUsers],
                  ['Combined Revenue', `$${overview.metrics.combinedRevenueUsd}`],
                  ['Ad Revenue', `$${overview.metrics.adRevenueUsd}`],
                  ['Active Ad Slots', overview.metrics.activeAdCampaigns],
                  ['Pending Ad Review', overview.metrics.pendingAdApprovals],
                  ['Video Jobs', `${overview.metrics.completedJobs}/${overview.metrics.totalJobs}`],
                  ['Ad Impressions', overview.metrics.totalAdImpressions],
                  ['Email Delivered', `${overview.metrics.deliveredEmails} (${overview.metrics.failedEmails} err)`],
                  ['App Downloads', overview.metrics.totalDownloads],
                  ['Server RSS Memory', `${overview.metrics.memoryUsedMb} MB`],
                ].map(([label, val]) => (
                  <div key={String(label)} className="admin-card glass-surface rounded-xl p-4 border">
                    <p className="text-[11px] opacity-70">{label}</p>
                    <p className="font-mono-num text-xl font-bold mt-1">{val}</p>
                  </div>
                ))}
              </div>

              <div className="admin-card glass-surface rounded-2xl p-6 border space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base">7-Day Real Revenue & Production Trend</h2>
                  <span className="text-xs opacity-70">Live invoices, paid ads & video jobs</span>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={overview.chartSeries || []}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                      <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} />
                      <Tooltip />
                      <Area type="monotone" dataKey="subscriptionUsd" stroke="#1E90FF" fill="#1E90FF" fillOpacity={0.25} name="Subscriptions ($)" />
                      <Area type="monotone" dataKey="adRevenueUsd" stroke="#F4B400" fill="#F4B400" fillOpacity={0.25} name="Ad Bookings ($)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* USERS TAB */}
          {activeTab === 'users' && overview && (
            <div className="space-y-4">
              <div className="admin-card glass-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border">
                <input
                  type="text"
                  value={creditReason}
                  onChange={(e) => setCreditReason(e.target.value)}
                  placeholder="Required Audit Reason for credit/ban changes"
                  className="flex-1 min-w-[240px] px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    exportCsvReport(
                      'users-report.csv',
                      ['UID', 'Email', 'Name', 'Plan', 'Credits', 'Status'],
                      filteredUsers.map((u) => [u.uid, u.email, u.displayName, u.plan, u.creditsBalance, u.status])
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-white/10 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
              <div className="admin-card glass-surface rounded-2xl p-5 overflow-x-auto border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 opacity-70">
                    <tr>
                      <th className="py-2 pr-4">User</th>
                      <th className="py-2 pr-4">Plan</th>
                      <th className="py-2 pr-4">Credits</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredUsers.map((u) => {
                      const isBanned = Boolean(overview.bannedUids?.[u.uid]);
                      return (
                        <tr key={u.uid}>
                          <td className="py-3 pr-4">
                            <p className="font-semibold">{u.displayName}</p>
                            <p className="opacity-70">{u.email}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              value={u.plan}
                              onChange={async (e) => {
                                await adminFetch(`/api/private-admin/users/${u.uid}/manage`, {
                                  method: 'POST',
                                  body: JSON.stringify({ plan: e.target.value, reason: creditReason }),
                                });
                                await loadAllAdminData();
                              }}
                              className="px-2 py-1 rounded bg-[#040C1E] border border-white/15 text-white capitalize"
                            >
                              {['free', 'starter', 'creator', 'pro', 'agency'].map((pl) => (
                                <option key={pl} value={pl}>{pl}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 pr-4 font-mono-num text-[#F4B400] font-bold">{u.creditsBalance}</td>
                          <td className="py-3 pr-4 capitalize">
                            {isBanned ? 'BANNED' : u.status}
                          </td>
                          <td className="py-3 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await adminFetch(`/api/private-admin/users/${u.uid}/manage`, {
                                  method: 'POST',
                                  body: JSON.stringify({ creditsDelta: 250, reason: creditReason }),
                                });
                                setActionMsg(`Added 250 credits to ${u.email}`);
                                await loadAllAdminData();
                              }}
                              className="px-2.5 py-1 rounded bg-[#1E90FF]/20 text-[#1E90FF] font-semibold cursor-pointer"
                            >
                              +250 Cr
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminFetch(`/api/private-admin/users/${u.uid}/manage`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    status: u.status === 'active' ? 'suspended' : 'active',
                                    reason: creditReason,
                                  }),
                                });
                                await loadAllAdminData();
                              }}
                              className="px-2.5 py-1 rounded bg-white/10 cursor-pointer"
                            >
                              {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminFetch(`/api/private-admin/users/${u.uid}/manage`, {
                                  method: 'POST',
                                  body: JSON.stringify({ ban: !isBanned, reason: creditReason }),
                                });
                                await loadAllAdminData();
                              }}
                              className="px-2.5 py-1 rounded bg-red-500/20 text-red-400 cursor-pointer"
                            >
                              {isBanned ? 'Unban' : 'Ban'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PROJECTS / VIDEO JOBS TAB */}
          {activeTab === 'projects' && overview && (
            <div className="admin-card glass-surface rounded-2xl p-5 overflow-x-auto border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 opacity-70">
                  <tr>
                    <th className="py-2 pr-4">Video Job</th>
                    <th className="py-2 pr-4">Phase</th>
                    <th className="py-2 pr-4">Duration</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(overview.jobs || []).map((j: any) => (
                    <tr key={j.jobId}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold">{j.title}</p>
                        <p className="opacity-60 font-mono-num">{j.jobId}</p>
                      </td>
                      <td className="py-3 pr-4 capitalize">{j.phase} ({j.progress}%)</td>
                      <td className="py-3 pr-4 font-mono-num">{j.actualDurationSeconds || j.targetDurationSeconds}s</td>
                      <td className="py-3 flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/private-admin/projects/${j.jobId}/action`, {
                              method: 'POST',
                              body: JSON.stringify({ action: 'retry' }),
                            });
                            await loadAllAdminData();
                          }}
                          className="px-2.5 py-1 rounded bg-[#F4B400]/20 text-[#F4B400] font-semibold cursor-pointer"
                        >
                          Retry
                        </button>
                        {j.finalVideoUrl && (
                          <a href={j.finalVideoUrl} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded bg-white/10 inline-flex items-center gap-1">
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

          {/* ADVERTISEMENT MANAGER TAB */}
          {activeTab === 'ads' && adsState && (
            <div className="space-y-6">
              {/* Direct Ad Publisher + Coupons + Ad Networks */}
              <div className="grid lg:grid-cols-12 gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminFetch('/api/private-admin/ads/campaigns/admin-create', {
                      method: 'POST',
                      body: JSON.stringify({
                        title: newAdTitle,
                        placementId: newAdPlacement,
                        targetUrl: newAdTarget,
                        mediaUrl: newAdMedia,
                        days: 30,
                      }),
                    });
                    setNewAdTitle('');
                    setNewAdMedia('');
                    setActionMsg('Direct ad published live immediately.');
                    await loadAllAdminData();
                  }}
                  className="lg:col-span-6 admin-card glass-surface rounded-2xl p-5 space-y-3 border"
                >
                  <h2 className="font-display font-bold text-sm">Publish Direct Platform / Partner Ad</h2>
                  <input
                    type="text"
                    required
                    value={newAdTitle}
                    onChange={(e) => setNewAdTitle(e.target.value)}
                    placeholder="Ad Headline"
                    className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                  />
                  <div className="grid sm:grid-cols-2 gap-3">
                    <select
                      value={newAdPlacement}
                      onChange={(e) => setNewAdPlacement(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                    >
                      {(adsState.placements || []).map((p: any) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <input
                      type="url"
                      required
                      value={newAdTarget}
                      onChange={(e) => setNewAdTarget(e.target.value)}
                      placeholder="https://destination.com"
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                    />
                  </div>
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      required
                      value={newAdMedia}
                      onChange={(e) => setNewAdMedia(e.target.value)}
                      placeholder="Media URL or upload creative ->"
                      className="flex-1 px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                    />
                    <label className="px-3 py-2 rounded-lg bg-white/10 text-xs font-semibold cursor-pointer inline-flex items-center gap-1">
                      <Upload className="w-3.5 h-3.5" /> Upload
                      <input
                        type="file"
                        accept="image/*,video/mp4,video/webm"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const res = await uploadMediaFile(f);
                          setNewAdMedia(res.url);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <button type="submit" className="btn-gold px-4 py-2 rounded-xl text-xs font-bold cursor-pointer">
                    Publish Live Ad Now
                  </button>
                </form>

                {/* Ad Networks + Coupons */}
                <div className="lg:col-span-6 space-y-4">
                  <div className="admin-card glass-surface rounded-2xl p-5 space-y-3 border">
                    <h2 className="font-display font-bold text-sm">Google AdSense / AdMob / Coupons</h2>
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <input
                        type="text"
                        defaultValue={adsState.adNetworks?.adsensePublisherId || ''}
                        onBlur={async (e) => {
                          await adminFetch('/api/private-admin/ads/networks', {
                            method: 'POST',
                            body: JSON.stringify({ adsensePublisherId: e.target.value }),
                          });
                        }}
                        placeholder="AdSense Publisher ID (ca-pub-...)"
                        className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                      />
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(adsState.adNetworks?.adsenseEnabled)}
                          onChange={async (e) => {
                            await adminFetch('/api/private-admin/ads/networks', {
                              method: 'POST',
                              body: JSON.stringify({ adsenseEnabled: e.target.checked }),
                            });
                            await loadAllAdminData();
                          }}
                          className="accent-[#F4B400]"
                        />
                        <span>Enable Google AdSense (Separate from Direct Ads)</span>
                      </label>
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await adminFetch('/api/private-admin/ads/coupons', {
                          method: 'POST',
                          body: JSON.stringify({ code: newCouponCode, discountPercent: newCouponPct, active: true }),
                        });
                        setNewCouponCode('');
                        setActionMsg('Coupon saved.');
                        await loadAllAdminData();
                      }}
                      className="flex gap-2 pt-2 border-t border-white/10"
                    >
                      <input
                        type="text"
                        required
                        value={newCouponCode}
                        onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                        placeholder="Coupon Code (e.g. SPRING25)"
                        className="flex-1 px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                      />
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={newCouponPct}
                        onChange={(e) => setNewCouponPct(Number(e.target.value))}
                        className="w-20 px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                      />
                      <button type="submit" className="btn-gold px-4 py-2 rounded-lg text-xs font-bold cursor-pointer">
                        Add Coupon
                      </button>
                    </form>
                  </div>
                </div>
              </div>

              {/* Advertiser Campaigns Moderation Queue */}
              <div className="admin-card glass-surface rounded-2xl p-5 overflow-x-auto border space-y-3">
                <h2 className="font-display font-bold text-sm">Campaign Bookings & Payment Verification Queue</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 opacity-70">
                    <tr>
                      <th className="py-2 pr-3">Campaign</th>
                      <th className="py-2 pr-3">Placement</th>
                      <th className="py-2 pr-3">Amount & Ref</th>
                      <th className="py-2 pr-3">Stats</th>
                      <th className="py-2">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(adsState.campaigns || []).map((c: any) => (
                      <tr key={c.id}>
                        <td className="py-3 pr-3">
                          <p className="font-semibold">{c.title}</p>
                          <p className="opacity-70">{c.advertiserName} · {c.status}</p>
                        </td>
                        <td className="py-3 pr-3">{c.placementId}</td>
                        <td className="py-3 pr-3 font-mono-num">
                          ${c.totalAmountUsd} ({c.paymentStatus})
                          {c.paymentReference && <p className="text-[10px] text-[#F4B400]">Ref: {c.paymentReference}</p>}
                        </td>
                        <td className="py-3 pr-3 font-mono-num">{c.impressions} imp / {c.clicks} clk</td>
                        <td className="py-3 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminFetch(`/api/private-admin/ads/campaigns/${c.id}/action`, {
                                method: 'POST',
                                body: JSON.stringify({ action: 'approve' }),
                              });
                              await loadAllAdminData();
                            }}
                            className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 font-semibold cursor-pointer"
                          >
                            Approve & Activate
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminFetch(`/api/private-admin/ads/campaigns/${c.id}/action`, {
                                method: 'POST',
                                body: JSON.stringify({ action: c.status === 'Paused' ? 'activate' : 'pause' }),
                              });
                              await loadAllAdminData();
                            }}
                            className="px-2.5 py-1 rounded bg-white/10 cursor-pointer"
                          >
                            {c.status === 'Paused' ? 'Resume' : 'Pause'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminFetch(`/api/private-admin/ads/campaigns/${c.id}/action`, {
                                method: 'POST',
                                body: JSON.stringify({ action: 'reject' }),
                              });
                              await loadAllAdminData();
                            }}
                            className="px-2.5 py-1 rounded bg-red-500/20 text-red-400 cursor-pointer"
                          >
                            Reject
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 18 Placements Pricing Table */}
              <div className="admin-card glass-surface rounded-2xl p-5 overflow-x-auto border space-y-3">
                <h2 className="font-display font-bold text-sm">Website & Mobile Ad Placements ({(adsState.placements || []).length})</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 opacity-70">
                    <tr>
                      <th className="py-2 pr-3">Placement</th>
                      <th className="py-2 pr-3">Daily $</th>
                      <th className="py-2 pr-3">Weekly $</th>
                      <th className="py-2 pr-3">Monthly $</th>
                      <th className="py-2 pr-3">CPM $</th>
                      <th className="py-2 pr-3">Rotation</th>
                      <th className="py-2">Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(adsState.placements || []).map((p: any) => (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold">{p.name}</p>
                          <p className="opacity-60">{p.surface} · {p.recommendedSize}</p>
                        </td>
                        {(['dailyUsd', 'weeklyUsd', 'monthlyUsd', 'cpmUsd'] as const).map((field) => (
                          <td key={field} className="py-2.5 pr-3">
                            <input
                              type="number"
                              step="0.5"
                              defaultValue={p[field]}
                              onBlur={async (e) => {
                                await adminFetch(`/api/private-admin/ads/placements/${p.id}`, {
                                  method: 'POST',
                                  body: JSON.stringify({ [field]: Number(e.target.value) }),
                                });
                              }}
                              className="w-16 px-2 py-1 rounded bg-[#040C1E] border border-white/15 text-white font-mono-num"
                            />
                          </td>
                        ))}
                        <td className="py-2.5 pr-3">
                          <select
                            value={p.rotationMode}
                            onChange={async (e) => {
                              await adminFetch(`/api/private-admin/ads/placements/${p.id}`, {
                                method: 'POST',
                                body: JSON.stringify({ rotationMode: e.target.value }),
                              });
                              await loadAllAdminData();
                            }}
                            className="px-2 py-1 rounded bg-[#040C1E] border border-white/15 text-white"
                          >
                            <option value="equal">Equal</option>
                            <option value="priority">Priority</option>
                            <option value="weighted">Weighted</option>
                          </select>
                        </td>
                        <td className="py-2.5">
                          <input
                            type="checkbox"
                            checked={p.active}
                            onChange={async (e) => {
                              await adminFetch(`/api/private-admin/ads/placements/${p.id}`, {
                                method: 'POST',
                                body: JSON.stringify({ active: e.target.checked }),
                              });
                              await loadAllAdminData();
                            }}
                            className="accent-[#F4B400]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* EMAIL MANAGEMENT TAB */}
          {activeTab === 'email' && emailState && (
            <div className="space-y-6">
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 admin-card glass-surface rounded-2xl p-5 space-y-4 border">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-sm">Email Provider & SMTP Configuration</h2>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        emailState.providerStatus?.configured
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {emailState.providerStatus?.configured ? 'Credentials Active' : 'Missing Secret Key / SMTP Pass'}
                    </span>
                  </div>
                  {!emailState.providerStatus?.configured && (
                    <p className="text-xs text-amber-300">{emailState.providerStatus?.reason}</p>
                  )}
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    <select
                      value={emailState.settings.activeProvider}
                      onChange={async (e) => {
                        await adminFetch('/api/private-admin/email/settings', {
                          method: 'POST',
                          body: JSON.stringify({ activeProvider: e.target.value }),
                        });
                        await loadAllAdminData();
                      }}
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    >
                      <option value="smtp">Custom SMTP</option>
                      <option value="gmail">Gmail SMTP</option>
                      <option value="resend">Resend API</option>
                      <option value="sendgrid">SendGrid API</option>
                      <option value="brevo">Brevo API</option>
                      <option value="mailgun">Mailgun SMTP</option>
                      <option value="ses">Amazon SES SMTP</option>
                    </select>
                    <input
                      type="text"
                      defaultValue={emailState.settings.smtpHost}
                      onBlur={async (e) => {
                        await adminFetch('/api/private-admin/email/settings', {
                          method: 'POST',
                          body: JSON.stringify({ smtpHost: e.target.value }),
                        });
                      }}
                      placeholder="SMTP Host (e.g. smtp.gmail.com)"
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    />
                    <input
                      type="email"
                      defaultValue={emailState.settings.senderEmail}
                      onBlur={async (e) => {
                        await adminFetch('/api/private-admin/email/settings', {
                          method: 'POST',
                          body: JSON.stringify({ senderEmail: e.target.value }),
                        });
                      }}
                      placeholder="Sender Email"
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    />
                    <input
                      type="text"
                      defaultValue={emailState.settings.senderName}
                      onBlur={async (e) => {
                        await adminFetch('/api/private-admin/email/settings', {
                          method: 'POST',
                          body: JSON.stringify({ senderName: e.target.value }),
                        });
                      }}
                      placeholder="Sender Name"
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await adminFetch('/api/private-admin/email/test-connection', { method: 'POST' });
                          setActionMsg('SMTP/Email provider verified successfully.');
                          await loadAllAdminData();
                        } catch (e) {
                          setActionErr(e instanceof Error ? e.message : 'SMTP check failed.');
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
                    >
                      Test Connection
                    </button>
                    <input
                      type="email"
                      value={testEmailAddr}
                      onChange={(e) => setTestEmailAddr(e.target.value)}
                      placeholder="Test recipient email"
                      className="px-3 py-2 rounded-xl bg-[#040C1E] border border-white/15 text-xs text-white"
                    />
                    <select
                      value={testEmailTmpl}
                      onChange={(e) => setTestEmailTmpl(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#040C1E] border border-white/15 text-xs text-white"
                    >
                      {(emailState.templates || []).map((t: any) => (
                        <option key={t.key} value={t.key}>{t.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await adminFetch('/api/private-admin/email/send-test', {
                            method: 'POST',
                            body: JSON.stringify({ toEmail: testEmailAddr, templateKey: testEmailTmpl }),
                          });
                          setActionMsg('Test email dispatched cleanly.');
                          await loadAllAdminData();
                        } catch (e) {
                          setActionErr(e instanceof Error ? e.message : 'Failed to send test email.');
                        }
                      }}
                      className="btn-gold px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Send Test Email
                    </button>
                  </div>
                </div>

                {/* Campaign Broadcaster */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await adminFetch('/api/private-admin/email/campaigns/send', {
                        method: 'POST',
                        body: JSON.stringify({
                          name: campaignName,
                          subject: campaignSubject,
                          heading: campaignName,
                          bodyHtml: campaignBody,
                        }),
                      });
                      setActionMsg(`Campaign sent: ${res.campaign.sentCount} delivered, ${res.campaign.failedCount} failed.`);
                      await loadAllAdminData();
                    } catch (err) {
                      setActionErr(err instanceof Error ? err.message : 'Campaign send error.');
                    }
                  }}
                  className="lg:col-span-6 admin-card glass-surface rounded-2xl p-5 space-y-3 border"
                >
                  <h2 className="font-display font-bold text-sm">
                    Send Marketing Campaign ({(emailState.subscribers || []).filter((s: any) => s.consentedMarketing && !s.unsubscribed).length} Consented Subscribers)
                  </h2>
                  <input
                    type="text"
                    required
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    placeholder="Campaign Title"
                    className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={campaignSubject}
                    onChange={(e) => setCampaignSubject(e.target.value)}
                    placeholder="Subject Line (supports {{user_name}})"
                    className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                  />
                  <textarea
                    rows={3}
                    required
                    value={campaignBody}
                    onChange={(e) => setCampaignBody(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                  />
                  <button type="submit" className="btn-gold px-4 py-2 rounded-xl text-xs font-bold cursor-pointer">
                    Broadcast to Consented Subscribers
                  </button>
                </form>
              </div>

              {/* Logs */}
              <div className="admin-card glass-surface rounded-2xl p-5 overflow-x-auto border space-y-3">
                <h2 className="font-display font-bold text-sm">Email Delivery Logs ({(emailState.logs || []).length})</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 opacity-70">
                    <tr>
                      <th className="py-2 pr-3">Recipient</th>
                      <th className="py-2 pr-3">Subject</th>
                      <th className="py-2 pr-3">Provider</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(emailState.logs || []).slice(0, 30).map((l: any) => (
                      <tr key={l.id}>
                        <td className="py-2 pr-3">{l.toEmail}</td>
                        <td className="py-2 pr-3 truncate max-w-[200px]">{l.subject}</td>
                        <td className="py-2 pr-3 uppercase">{l.provider}</td>
                        <td className={`py-2 pr-3 font-bold uppercase ${l.status === 'delivered' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {l.status}
                        </td>
                        <td className="py-2 text-[11px] opacity-80">{l.errorMessage || l.providerMessageId || 'OK'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* APP RELEASES & QR DOWNLOAD MANAGER TAB */}
          {activeTab === 'releases' && releasesState && (
            <div className="space-y-6">
              <div className="grid lg:grid-cols-12 gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!relFile) return;
                    const fd = new FormData();
                    fd.append('file', relFile);
                    fd.append('platform', relPlatform);
                    fd.append('packageType', relPackage);
                    fd.append('version', relVersion);
                    fd.append('minOsVersion', relMinOs);
                    await adminFetch('/api/private-admin/releases/upload', { method: 'POST', body: fd });
                    setRelFile(null);
                    setActionMsg('Installer package uploaded, SHA-256 hashed, and published.');
                    await loadAllAdminData();
                  }}
                  className="lg:col-span-6 admin-card glass-surface rounded-2xl p-5 space-y-3 border"
                >
                  <h2 className="font-display font-bold text-sm">Upload Verified App Installer Binary</h2>
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    <select
                      value={relPlatform}
                      onChange={(e) => setRelPlatform(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    >
                      <option value="android">Android</option>
                      <option value="windows">Windows PC</option>
                      <option value="macos">macOS</option>
                      <option value="linux">Linux</option>
                    </select>
                    <select
                      value={relPackage}
                      onChange={(e) => setRelPackage(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    >
                      <option value="apk">Android APK</option>
                      <option value="exe">Windows EXE</option>
                      <option value="msix">Windows MSIX</option>
                      <option value="dmg">macOS DMG</option>
                      <option value="pkg">macOS PKG</option>
                      <option value="appimage">Linux AppImage</option>
                      <option value="deb">Linux DEB</option>
                      <option value="rpm">Linux RPM</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={relVersion}
                      onChange={(e) => setRelVersion(e.target.value)}
                      placeholder="Version (e.g. 1.2.0)"
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    />
                    <input
                      type="text"
                      value={relMinOs}
                      onChange={(e) => setRelMinOs(e.target.value)}
                      placeholder="Min OS (e.g. Android 10+)"
                      className="px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white"
                    />
                  </div>
                  <input
                    type="file"
                    required
                    accept=".apk,.aab,.exe,.msi,.msix,.dmg,.pkg,.appimage,.deb,.rpm,.zip"
                    onChange={(e) => setRelFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-300"
                  />
                  <button type="submit" className="btn-gold px-4 py-2 rounded-xl text-xs font-bold cursor-pointer">
                    Upload & Publish Installer
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminFetch('/api/private-admin/releases/store-link', {
                      method: 'POST',
                      body: JSON.stringify({
                        platform: 'ios',
                        packageType: 'app_store',
                        version: relVersion,
                        storeUrl: relStoreUrl,
                      }),
                    });
                    setRelStoreUrl('');
                    setActionMsg('Official store listing published.');
                    await loadAllAdminData();
                  }}
                  className="lg:col-span-6 admin-card glass-surface rounded-2xl p-5 space-y-3 border"
                >
                  <h2 className="font-display font-bold text-sm">Register Official App Store / Play Store Link</h2>
                  <input
                    type="url"
                    required
                    value={relStoreUrl}
                    onChange={(e) => setRelStoreUrl(e.target.value)}
                    placeholder="https://apps.apple.com/... or https://play.google.com/..."
                    className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer">
                    Save Store URL
                  </button>
                  <div className="pt-3 border-t border-white/10 flex items-center gap-4">
                    <img src="/api/downloads/qr?path=/download&format=png" alt="Download QR" className="w-20 h-20 rounded-lg bg-white p-1" />
                    <div className="text-xs space-y-1">
                      <p className="font-semibold">Mobile QR Code (/download)</p>
                      <div className="flex gap-2">
                        <a href="/api/downloads/qr?path=/download&format=png&download=1" className="text-[#F4B400] underline">Download PNG</a>
                        <a href="/api/downloads/qr?path=/download&format=svg&download=1" className="text-[#1E90FF] underline">Download SVG</a>
                      </div>
                    </div>
                  </div>
                </form>
              </div>

              <div className="admin-card glass-surface rounded-2xl p-5 overflow-x-auto border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 opacity-70">
                    <tr>
                      <th className="py-2 pr-3">Platform</th>
                      <th className="py-2 pr-3">Version</th>
                      <th className="py-2 pr-3">Size / SHA-256</th>
                      <th className="py-2 pr-3">Downloads</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(releasesState.releases || []).map((r: any) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 uppercase font-bold">{r.platform} · {r.packageType}</td>
                        <td className="py-2.5 pr-3 font-mono-num">v{r.version}</td>
                        <td className="py-2.5 pr-3 font-mono-num text-[11px]">
                          {r.fileSizeLabel} · {r.sha256 ? r.sha256.slice(0, 14) + '...' : 'Store URL'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-num">{r.downloadsCount}</td>
                        <td className="py-2.5 flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminFetch(`/api/private-admin/releases/${r.id}/toggle`, {
                                method: 'POST',
                                body: JSON.stringify({ isPublished: !r.isPublished }),
                              });
                              await loadAllAdminData();
                            }}
                            className="px-2.5 py-1 rounded bg-white/10 cursor-pointer"
                          >
                            {r.isPublished ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminFetch(`/api/private-admin/releases/${r.id}`, { method: 'DELETE' });
                              await loadAllAdminData();
                            }}
                            className="p-1 rounded bg-red-500/20 text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SYSTEM SETTINGS & ANNOUNCEMENTS TAB */}
          {activeTab === 'settings' && overview && (
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 admin-card glass-surface rounded-2xl p-5 space-y-4 border">
                <h2 className="font-display font-bold text-sm">Platform & Currency Controls</h2>
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="opacity-70">ETB per 1 USD Rate</span>
                    <input
                      type="number"
                      defaultValue={overview.systemConfig?.etbExchangeRate || 125}
                      onBlur={async (e) => {
                        await adminFetch('/api/private-admin/system-config', {
                          method: 'POST',
                          body: JSON.stringify({ etbExchangeRate: Number(e.target.value) }),
                        });
                        await loadAllAdminData();
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white font-mono-num"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="opacity-70">Tax % (Applied on Ads)</span>
                    <input
                      type="number"
                      defaultValue={overview.systemConfig?.taxRatePercent || 0}
                      onBlur={async (e) => {
                        await adminFetch('/api/private-admin/system-config', {
                          method: 'POST',
                          body: JSON.stringify({ taxRatePercent: Number(e.target.value) }),
                        });
                        await loadAllAdminData();
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-white font-mono-num"
                    />
                  </label>
                </div>
                <div className="space-y-2 text-xs">
                  {[
                    ['enableOmniVideo', 'Enable Gemini Omni Video Clips'],
                    ['enableLyriaMusic', 'Enable Lyria Music Synthesis'],
                    ['maintenanceMode', 'Maintenance Mode'],
                  ].map(([k, label]) => (
                    <label key={k} className="flex items-center justify-between p-2.5 rounded-lg bg-[#040C1E] border border-white/10 cursor-pointer">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(overview.providerSettings?.[k])}
                        onChange={async (e) => {
                          await adminFetch('/api/private-admin/ai-settings', {
                            method: 'POST',
                            body: JSON.stringify({ [k]: e.target.checked }),
                          });
                          await loadAllAdminData();
                        }}
                        className="accent-[#F4B400]"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await adminFetch('/api/private-admin/announcements', {
                    method: 'POST',
                    body: JSON.stringify({ title: annTitle, message: annMsg, active: true }),
                  });
                  setAnnTitle('');
                  setAnnMsg('');
                  setActionMsg('Platform announcement published.');
                  await loadAllAdminData();
                }}
                className="lg:col-span-6 admin-card glass-surface rounded-2xl p-5 space-y-3 border"
              >
                <h2 className="font-display font-bold text-sm">Publish Site Announcement Banner</h2>
                <input
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Banner Title"
                  className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={annMsg}
                  onChange={(e) => setAnnMsg(e.target.value)}
                  placeholder="Announcement message shown cleanly at top of public pages"
                  className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                />
                <button type="submit" className="btn-gold px-4 py-2 rounded-xl text-xs font-bold cursor-pointer">
                  Publish Announcement
                </button>
                <div className="space-y-2 pt-2">
                  {(overview.announcements || []).map((a: any) => (
                    <div key={a.id} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#040C1E] border border-white/10">
                      <span className="truncate"><strong>{a.title}:</strong> {a.message}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminFetch('/api/private-admin/announcements', {
                            method: 'POST',
                            body: JSON.stringify({ deleteId: a.id }),
                          });
                          await loadAllAdminData();
                        }}
                        className="text-red-400 cursor-pointer ml-2"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </form>
            </div>
          )}

          {/* RBAC ROLES TAB */}
          {activeTab === 'roles' && rolesState && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await adminFetch('/api/private-admin/roles', {
                    method: 'POST',
                    body: JSON.stringify({
                      email: newMemberEmail,
                      displayName: newMemberName || newMemberEmail.split('@')[0],
                      role: newMemberRole,
                      active: true,
                    }),
                  });
                  setNewMemberEmail('');
                  setNewMemberName('');
                  setActionMsg('Admin role & permissions updated.');
                  await loadAllAdminData();
                }}
                className="lg:col-span-5 admin-card glass-surface rounded-2xl p-5 space-y-3 border"
              >
                <h2 className="font-display font-bold text-sm">Grant / Update Admin Role</h2>
                <input
                  type="email"
                  required
                  value={newMemberEmail}
                  onChange={(e) => setNewMemberEmail(e.target.value)}
                  placeholder="Admin Google Email"
                  className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                />
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="Display Name"
                  className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                />
                <select
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#040C1E] border border-white/15 text-xs text-white"
                >
                  {(rolesState.roles || []).map((r: string) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <button type="submit" className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer">
                  Save Administrator Role
                </button>
              </form>

              <div className="lg:col-span-7 admin-card glass-surface rounded-2xl p-5 space-y-3 border">
                <h2 className="font-display font-bold text-sm">Authorized Administration Team</h2>
                {(rolesState.members || []).map((m: any) => (
                  <div key={m.email} className="rounded-xl bg-[#040C1E] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-white">{m.displayName} ({m.email})</p>
                      <p className="text-[#F4B400] text-[11px] font-semibold">
                        {m.role} · 2FA: {m.totpEnabled ? 'Active' : 'Enrollment Pending'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminFetch('/api/private-admin/roles', {
                            method: 'POST',
                            body: JSON.stringify({
                              email: m.email,
                              displayName: m.displayName,
                              role: m.role,
                              active: m.active,
                              reset2fa: true,
                            }),
                          });
                          setActionMsg(`2FA reset for ${m.email}`);
                          await loadAllAdminData();
                        }}
                        className="px-2.5 py-1 rounded bg-white/10 cursor-pointer"
                      >
                        Reset 2FA
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AUDIT LOGS TAB */}
          {activeTab === 'audit' && (
            <div className="admin-card glass-surface rounded-2xl p-5 overflow-x-auto border space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-sm">Immutable Security & Activity Audit Log</h2>
                <button
                  type="button"
                  onClick={() =>
                    exportCsvReport(
                      'audit-logs.csv',
                      ['Time', 'Actor', 'Role', 'Action', 'Target', 'Details'],
                      auditLogs.map((l) => [l.createdAt, l.actorEmail, l.actorRole, l.action, l.targetId, l.details])
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 opacity-70">
                  <tr>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Target</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {auditLogs.slice(0, 100).map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-3 font-mono-num text-[11px] opacity-70">{String(l.createdAt).slice(0, 19).replace('T', ' ')}</td>
                      <td className="py-2 pr-3">{l.actorEmail} ({l.actorRole})</td>
                      <td className="py-2 pr-3 font-semibold text-[#F4B400]">{l.action}</td>
                      <td className="py-2 pr-3 font-mono-num">{l.targetId}</td>
                      <td className="py-2 opacity-80">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
