import React, { useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, Sparkles, X } from 'lucide-react';
import { PRICING_TIERS } from '../data/catalog.ts';

export const PAYPAL_CHECKOUT_URL = 'https://www.paypal.com/ncp/payment/E5UA4KSL9FVFU';

export interface PaymentModalContext {
  open: boolean;
  reason: 'plan_upgrade' | 'credit_pack' | 'free_finished' | 'create_gate';
  planId?: string;
  planName?: string;
  priceLabel?: string;
  creditsLabel?: string;
  message?: string;
}

interface PayPalPaymentModalProps {
  modal: PaymentModalContext;
  currentPlan?: string;
  creditsBalance?: number;
  onClose: () => void;
  onConfirmPaid?: (opts: { plan?: string; packId?: string; paypalRef?: string }) => Promise<void>;
}

export function PayPalPaymentModal({
  modal,
  currentPlan = 'free',
  creditsBalance = 0,
  onClose,
  onConfirmPaid,
}: PayPalPaymentModalProps) {
  const [selectedTierId, setSelectedTierId] = useState(
    modal.planId && modal.planId !== 'free' ? modal.planId : 'creator'
  );
  const [paypalRef, setPaypalRef] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!modal.open) return null;

  const paidTiers = PRICING_TIERS.filter((t) => t.monthlyUsd > 0);
  const activeTier = paidTiers.find((t) => t.id === selectedTierId) || paidTiers[1] || paidTiers[0];
  const isExhausted = modal.reason === 'free_finished' || modal.reason === 'create_gate';

  const handleConfirmReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConfirmPaid) return;
    setConfirming(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      await onConfirmPaid({
        plan: modal.planId && modal.planId.startsWith('pack_') ? undefined : activeTier.id,
        packId: modal.planId && modal.planId.startsWith('pack_') ? modal.planId : undefined,
        paypalRef: paypalRef.trim() || undefined,
      });
      setStatusMsg('Plan credits synchronized! You can continue creating immediately.');
      setPaypalRef('');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to sync checkout.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-lg w-full glass-surface rounded-2xl border border-[#F4B400]/40 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#071636]/90">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F4B400]/15 text-[#F4B400] flex items-center justify-center">
              {isExhausted ? <Sparkles className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-white">
                {isExhausted
                  ? 'Free Plan Credits Finished — Upgrade to Create'
                  : modal.planName
                  ? `Checkout · ${modal.planName}`
                  : 'Complete Payment with PayPal'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Current Plan: <span className="capitalize text-white">{currentPlan}</span> · Balance:{' '}
                <span className="font-mono-num text-[#F4B400]">{creditsBalance} credits</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close payment modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {modal.message && (
            <div className="rounded-xl bg-[#F4B400]/10 border border-[#F4B400]/30 px-4 py-3 text-xs text-[#F4B400] leading-relaxed">
              {modal.message}
            </div>
          )}

          {!modal.planId?.startsWith('pack_') && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-300">Select Subscription Plan</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {paidTiers.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setSelectedTierId(tier.id)}
                    className={`rounded-xl p-2.5 border text-left transition-colors cursor-pointer ${
                      activeTier.id === tier.id
                        ? 'border-[#F4B400] bg-[#F4B400]/15 text-white'
                        : 'border-white/10 bg-[#040C1E]/80 text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <p className="text-xs font-bold">{tier.name}</p>
                    <p className="font-mono-num text-sm font-bold text-[#F4B400] mt-0.5">
                      ${tier.monthlyUsd}/mo
                    </p>
                    <p className="text-[10px] text-slate-400 truncate mt-0.5">{tier.credits}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl bg-[#040C1E] border border-white/10 p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400">Selected Checkout Package</p>
              <p className="font-display font-bold text-white text-base mt-0.5">
                {modal.planId?.startsWith('pack_')
                  ? modal.planName
                  : `${activeTier.name} Plan (${activeTier.credits})`}
              </p>
            </div>
            <div className="text-right font-mono-num">
              <p className="text-xl font-bold text-[#F4B400]">
                {modal.priceLabel || `$${activeTier.monthlyUsd}`}
              </p>
              <p className="text-[11px] text-slate-400">
                {modal.planId?.startsWith('pack_') ? 'One-time pack' : 'Monthly'}
              </p>
            </div>
          </div>

          {/* Official PayPal Checkout Widget */}
          <div className="flex flex-col items-center gap-3 py-1">
            <div className="inline-flex flex-col items-center gap-2 rounded-xl bg-white p-4 text-slate-900 shadow-lg w-full max-w-xs">
              <form
                action={PAYPAL_CHECKOUT_URL}
                method="post"
                target="_blank"
                className="flex flex-col items-center gap-2 w-full"
              >
                <input
                  type="submit"
                  value="Buy Now with PayPal"
                  className="cursor-pointer font-bold border-0 rounded-lg px-6 h-11 w-full text-sm"
                  style={{ backgroundColor: '#FFD140', color: '#000000' }}
                />
                <img
                  src="https://www.paypalobjects.com/images/Debit_Credit.svg"
                  alt="Debit or Credit Card accepted via PayPal"
                  className="h-6"
                />
                <div className="text-[11px] text-slate-600 flex items-center gap-1">
                  <span>Powered by</span>
                  <img
                    src="https://www.paypalobjects.com/paypal-ui/logos/svg/paypal-wordmark-color.svg"
                    alt="PayPal"
                    className="h-3.5"
                  />
                </div>
              </form>
            </div>
            <a
              href={PAYPAL_CHECKOUT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[#1E90FF] hover:underline inline-flex items-center gap-1"
            >
              Open PayPal Checkout in new tab <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {onConfirmPaid && (
            <form onSubmit={handleConfirmReference} className="pt-3 border-t border-white/10 space-y-2.5">
              <p className="text-[11px] text-slate-400">
                Already completed PayPal checkout? Enter your PayPal Receipt / Transaction ID to apply your credits to this workspace:
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={paypalRef}
                  onChange={(e) => setPaypalRef(e.target.value)}
                  placeholder="PayPal Transaction ID (e.g. 8AB12345CD678901E)"
                  className="flex-1 px-3 py-2 rounded-xl bg-[#040C1E] border border-white/15 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={confirming}
                  className="btn-gold px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {confirming ? 'Syncing...' : 'Activate'}
                </button>
              </div>
              {statusMsg && <p className="text-xs text-emerald-400">{statusMsg}</p>}
              {errMsg && <p className="text-xs text-red-400">{errMsg}</p>}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
