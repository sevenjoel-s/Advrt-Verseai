import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { AdvrtLogo } from './AdvrtLogo.tsx';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';

export function EmailVerificationPage({
  mode,
  onDone,
}: {
  mode: 'verify' | 'unsubscribe';
  onDone: () => void;
}) {
  const { user, refreshBilling } = useAuth();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Validating secure token...');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || '';
    if (!token) {
      setStatus('error');
      setMessage('No verification token found in this link.');
      return;
    }

    const endpoint = mode === 'unsubscribe' ? '/api/email/unsubscribe' : '/api/email/verify-token';
    void fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Verification failed.');
        setStatus('success');
        if (mode === 'unsubscribe') {
          setMessage(`Email address ${d.email} has been unsubscribed from marketing dispatches.`);
        } else {
          setMessage(`Email verified for ${d.email}. Your account is now confirmed.`);
          await refreshBilling();
        }
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Invalid or expired link.');
      });
  }, [mode]);

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await apiFetch<{ expiresInMinutes: number }>('/api/email/request-verification', {
        method: 'POST',
      });
      setMessage(`A fresh verification link was sent to ${user?.email}. Valid for ${res.expiresInMinutes} minutes.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#040C1E] text-white flex items-center justify-center p-6">
      <div className="max-w-md w-full glass-surface rounded-2xl p-8 text-center space-y-5">
        <div className="flex justify-center">
          <AdvrtLogo size="md" showWordmark showTagline={false} />
        </div>

        {status === 'loading' && (
          <div className="py-6 space-y-3">
            <Loader2 className="w-8 h-8 text-[#F4B400] animate-spin mx-auto" />
            <p className="text-sm text-slate-300">{message}</p>
          </div>
        )}

        {status === 'success' && (
          <div className="py-4 space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            </div>
            <h1 className="font-display text-xl font-bold text-white">
              {mode === 'unsubscribe' ? 'Preferences Updated' : 'Email Address Verified'}
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={onDone}
              className="btn-gold w-full py-3 rounded-xl text-sm font-bold cursor-pointer"
            >
              Return to Advrt Verse AI
            </button>
          </div>
        )}

        {status === 'error' && (
          <div className="py-4 space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6 text-red-400" />
            </div>
            <h1 className="font-display text-xl font-bold text-white">Verification Issue</h1>
            <p className="text-sm text-red-200 leading-relaxed">{message}</p>
            <div className="space-y-2">
              {user && mode === 'verify' && (
                <button
                  type="button"
                  disabled={resending}
                  onClick={handleResend}
                  className="btn-gold w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MailCheck className="w-4 h-4" />
                  {resending ? 'Sending...' : 'Request New Verification Link'}
                </button>
              )}
              <button
                type="button"
                onClick={onDone}
                className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                Back to Homepage
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
