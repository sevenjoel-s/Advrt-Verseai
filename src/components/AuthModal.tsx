import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AdvrtLogo } from './AdvrtLogo.tsx';

export type AuthModalView = 'login' | 'signup' | 'check_email' | 'verification_blocked';

interface AuthModalProps {
  open: boolean;
  view: AuthModalView;
  emailNotice: string | null;
  authError: string | null;
  signingIn: boolean;
  onChangeView: (view: AuthModalView) => void;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (name: string, email: string, password: string) => Promise<void>;
  onResendVerification: () => Promise<void>;
  onRecheckVerification: () => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onSignOutUnverified: () => Promise<void>;
}

export function AuthModal({
  open,
  view,
  emailNotice,
  authError,
  signingIn,
  onChangeView,
  onClose,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onResendVerification,
  onRecheckVerification,
  onPasswordReset,
  onSignOutUnverified,
}: AuthModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localMsg, setLocalMsg] = useState<string | null>(null);

  if (!open) return null;

  const isBlockedScreen = view === 'verification_blocked';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalMsg(null);
    if (view === 'signup') {
      await onEmailSignUp(name.trim(), email.trim(), password);
    } else if (view === 'login') {
      await onEmailSignIn(email.trim(), password);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setLocalMsg('Enter your email address first to receive a password reset email.');
      return;
    }
    await onPasswordReset(email.trim());
    setLocalMsg(`Password reset email sent to ${email.trim()}.`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-md w-full glass-surface rounded-2xl border border-white/15 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#071636]/80">
          <AdvrtLogo size="sm" showWordmark showTagline={false} />
          {!isBlockedScreen && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close sign in"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {view === 'check_email' && (
            <div className="text-center space-y-4 py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center mx-auto">
                <MailCheck className="w-6 h-6 text-emerald-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-white">Check Your Email</h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  We sent a verification link to{' '}
                  <strong className="text-[#F4B400]">{emailNotice || email}</strong>. Your account was created and will stay signed out until you click the verification link in your email.
                </p>
              </div>
              <div className="rounded-xl bg-[#040C1E] border border-white/10 p-3 text-xs text-slate-400">
                After verifying your email address, return here and sign in with your email and password to unlock saving and AI studios.
              </div>
              <button
                type="button"
                onClick={() => onChangeView('login')}
                className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                Go to Sign In
              </button>
            </div>
          )}

          {view === 'verification_blocked' && (
            <div className="text-center space-y-4 py-2">
              <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6 text-[#F4B400]" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-white">
                  Email Verification Required
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Check your email <strong className="text-[#F4B400]">{emailNotice}</strong> &amp; verify your account before entering the workspace or saving files.
                </p>
              </div>
              {authError && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-red-200">
                  {authError}
                </div>
              )}
              {localMsg && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">
                  {localMsg}
                </div>
              )}
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={async () => {
                    await onRecheckVerification();
                  }}
                  className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  I Verified My Email — Enter &amp; Enable Save
                </button>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={async () => {
                    await onResendVerification();
                    setLocalMsg(`Verification email re-sent to ${emailNotice}.`);
                  }}
                  className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Resend Verification Email
                </button>
                <button
                  type="button"
                  onClick={onSignOutUnverified}
                  className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Sign Out &amp; Use Another Account
                </button>
              </div>
            </div>
          )}

          {(view === 'login' || view === 'signup') && (
            <>
              <div className="flex rounded-xl bg-[#040C1E] p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => onChangeView('login')}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    view === 'login' ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onChangeView('signup')}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    view === 'signup' ? 'bg-[#F4B400] text-[#040C1E]' : 'text-slate-300'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {authError && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-2.5 text-xs text-red-200">
                  {authError}
                </div>
              )}
              {localMsg && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2.5 text-xs text-emerald-200">
                  {localMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {view === 'signup' && (
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">Full Name</span>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your Name"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                      />
                    </div>
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Email Address</span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                    />
                  </div>
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-300">Password</span>
                    {view === 'login' && (
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        className="text-[11px] text-[#1E90FF] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#040C1E] border border-white/15 text-sm text-white"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {signingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                  {view === 'signup' ? 'Sign Up & Send Verification Email' : 'Sign In'}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-white/10" />
                <span className="px-3 text-[11px] text-slate-500 uppercase">or</span>
                <div className="flex-grow border-t border-white/10" />
              </div>

              <button
                type="button"
                disabled={signingIn}
                onClick={onGoogleSignIn}
                className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                Continue with Google
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
