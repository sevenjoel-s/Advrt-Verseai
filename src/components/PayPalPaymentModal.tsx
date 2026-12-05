import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, Sparkles, X } from 'lucide-react';
import { CREDIT_PACK_CATALOG, PRICING_TIERS } from '../data/catalog.ts';

export const PAYPAL_CHECKOUT_URL = 'https://www.paypal.com/ncp/payment/E5UA4KSL9FVFU';

export interface PaymentModalContext {
  open: boolean;
  reason: 'plan_upgrade' | 'credit_pack' | 'free_finished' | 'create_gate';
  planId?: string;
  planName?: string;
  priceLabel?: string;
  creditsLabel?: string;
  billingCycle?: 'monthly' | 'annual';
  amountUsd?: number;
  message?: string;
}

interface PayPalPaymentModalProps {
  modal: PaymentModalContext;
  currentPlan?: string;
  creditsBalance?: number;
  onClose: () => void;
  onConfirmPaid?: (opts: {
    plan?: string;
    packId?: string;
    billingCycle?: 'monthly' | 'annual';
    paypalRef?: string;
  }) => Promise<void>;
}

export function PayPalPaymentModal({
  modal,
  currentPlan = 'free',
  creditsBalance = 0,
  onClose,
  onConfirmPaid,
}: PayPalPaymentModalProps) {
  const paidTiers = PRICING_TIERS.filter((t) => t.monthlyUsd > 0);
  const [selectedTierId, setSelectedTierId] = useState<string>(
    modal.planId && !modal.planId.startsWith('pack_') && modal.planId !== 'free'
      ? modal.planId
      : 'creator'
  );
  const [selectedPackId, setSelectedPackId] = useState<string | null>(
    modal.planId?.startsWith('pack_') ? modal.planId : null
  );
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>(
    modal.billingCycle || 'monthly'
  );
  const [paypalRef, setPaypalRef] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Live-sync modal props whenever a new plan, pack, or cycle is clicked
  useEffect(() => {
    if (!modal.open) return;
    setErrMsg(null);
    setStatusMsg(null);
    if (modal.planId?.startsWith('pack_')) {
      setSelectedPackId(modal.planId);
    } else {
      setSelectedPackId(null);
      if (modal.planId && modal.planId !== 'free') {
        setSelectedTierId(modal.planId);
      } else {
        setSelectedTierId('creator');
      }
    }
    setBillingCycle(modal.billingCycle || 'monthly');
  }, [modal.open, modal.planId, modal.billingCycle]);

  if (!modal.open) return null;

  const isPack = Boolean(selectedPackId);
  const activePack =
    CREDIT_PACK_CATALOG.find((p) => p.id === selectedPackId) || CREDIT_PACK_CATALOG[0];
  const activeTier = paidTiers.find((t) => t.id === selectedTierId) || paidTiers[1] || paidTiers[0];
  const isExhausted = modal.reason === 'free_finished' || modal.reason === 'create_gate';

  const checkoutAmountUsd = isPack
    ? activePack.priceUsd
    : billingCycle === 'annual'
    ? activeTier.annualUsd
    : activeTier.monthlyUsd;

  const checkoutPackageTitle = isPack
    ? `${activePack.name} (${activePack.credits.toLocaleString()} credits)`
    : `${activeTier.name} Plan (${activeTier.credits})`;

  const checkoutCycleLabel = isPack
    ? 'One-time pack'
    : billingCycle === 'annual'
    ? 'Annual billing'
    : 'Monthly billing';

  const checkoutDisplayPrice = isPack
    ? `$${checkoutAmountUsd}`
    : billingCycle === 'annual'
    ? `$${checkoutAmountUsd}/yr`
    : `$${checkoutAmountUsd}/mo`;

  const paypalCheckoutHref = `${PAYPAL_CHECKOUT_URL}?amount=${encodeURIComponent(
    String(checkoutAmountUsd)
  )}&item_name=${encodeURIComponent(checkoutPackageTitle)}`;

  const handleConfirmReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConfirmPaid) return;
    setConfirming(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      await onConfirmPaid({
        plan: isPack ? undefined : activeTier.id,
        packId: isPack && selectedPackId ? selectedPackId : undefined,
        billingCycle: isPack ? 'monthly' : billingCycle,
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
      <div className="max-w-lg w-full glass-surface rounded-2xl border border-[#F4B400]/40 shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#071636]/90">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F4B400]/15 text-[#F4B400] flex items-center justify-center">
              {isExhausted ? <Sparkles className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-white">
                {isExhausted
                  ? 'Insufficient Balance — Pay Now'
                  : isPack
                  ? `Checkout · ${activePack.name}`
                  : `Checkout · ${activeTier.name} Plan`}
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

          {!isPack ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-300">Select Subscription Plan</p>
                <div className="inline-flex items-center rounded-lg bg-[#040C1E] border border-white/10 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      billingCycle === 'monthly'
                        ? 'bg-[#F4B400] text-[#040C1E]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      billingCycle === 'annual'
                        ? 'bg-[#F4B400] text-[#040C1E]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Annual
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {paidTiers.map((tier) => {
                  const tierPrice = billingCycle === 'annual' ? tier.annualUsd : tier.monthlyUsd;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => {
                        setSelectedPackId(null);
                        setSelectedTierId(tier.id);
                      }}
                      className={`rounded-xl p-2.5 border text-left transition-colors cursor-pointer ${
                        activeTier.id === tier.id
                          ? 'border-[#F4B400] bg-[#F4B400]/15 text-white'
                          : 'border-white/10 bg-[#040C1E]/80 text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <p className="text-xs font-bold">{tier.name}</p>
                      <p className="font-mono-num text-sm font-bold text-[#F4B400] mt-0.5">
                        ${tierPrice}/{billingCycle === 'annual' ? 'yr' : 'mo'}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate mt-0.5">{tier.credits}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-300">Select Top-Up Credit Pack</p>
                <button
                  type="button"
                  onClick={() => setSelectedPackId(null)}
                  className="text-[11px] text-[#F4B400] hover:underline cursor-pointer"
                >
                  Switch to Subscription Plans
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {CREDIT_PACK_CATALOG.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => setSelectedPackId(pack.id)}
                    className={`rounded-xl p-2.5 border text-left transition-colors cursor-pointer ${
                      activePack.id === pack.id
                        ? 'border-[#F4B400] bg-[#F4B400]/15 text-white'
                        : 'border-white/10 bg-[#040C1E]/80 text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <p className="text-xs font-bold">{pack.credits.toLocaleString()} Credits</p>
                    <p className="font-mono-num text-sm font-bold text-[#F4B400] mt-0.5">
                      ${pack.priceUsd}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl bg-[#040C1E] border border-[#F4B400]/30 p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400">Selected Checkout Package</p>
              <p className="font-display font-bold text-white text-base mt-0.5">
                {checkoutPackageTitle}
              </p>
            </div>
            <div className="text-right font-mono-num shrink-0">
              <p className="text-2xl font-bold text-[#F4B400]">{checkoutDisplayPrice}</p>
              <p className="text-[11px] text-slate-400">{checkoutCycleLabel}</p>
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
                <input type="hidden" name="amount" value={checkoutAmountUsd} />
                <input type="hidden" name="item_name" value={checkoutPackageTitle} />
                <input type="hidden" name="currency_code" value="USD" />
                <input
                  type="submit"
                  value={`Pay Now — $${checkoutAmountUsd} with PayPal`}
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
              href={paypalCheckoutHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[#1E90FF] hover:underline inline-flex items-center gap-1"
            >
              Pay Now (${checkoutAmountUsd}) in new tab <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {onConfirmPaid && (
            <form onSubmit={handleConfirmReference} className="pt-3 border-t border-white/10 space-y-2.5">
              <p className="text-[11px] text-slate-400">
                Completed PayPal payment? Enter your PayPal Receipt / Transaction ID to activate{' '}
                <strong className="text-white">{checkoutPackageTitle}</strong> (${checkoutAmountUsd}) on your account:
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
