import React, { Component, createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { AuthModal, AuthModalView } from '../components/AuthModal.tsx';
import { PayPalPaymentModal, PaymentModalContext } from '../components/PayPalPaymentModal.tsx';
import { auth, googleProvider, testFirestoreConnection } from '../lib/firebase.ts';
import { apiFetch, registerPaymentRequiredListener } from '../lib/api.ts';
import { ensureUserProfileDoc } from '../lib/firestoreRepo.ts';

export interface BackendAccount {
  uid: string;
  email: string;
  displayName: string;
  plan: 'free' | 'starter' | 'creator' | 'pro' | 'agency';
  billingCycle: 'monthly' | 'annual';
  creditsBalance: number;
  status: 'active' | 'suspended';
  totalVideos: number;
  totalImages: number;
}

export interface CreditTransactionItem {
  id: string;
  operation: string;
  provider: string;
  estimatedCredits: number;
  actualCredits: number;
  delta: number;
  status: string;
  note: string;
  createdAt: string;
}

export interface InvoiceItem {
  id: string;
  plan: string;
  billingCycle: string;
  amountUsd: number;
  creditsGranted: number;
  status: string;
  createdAt: string;
}

export const UNLIMITED_FREE_EMAIL = 'sevenjoel326@gmail.com';

interface OpenPaymentModalOptions {
  reason?: PaymentModalContext['reason'];
  planId?: string;
  planName?: string;
  priceLabel?: string;
  creditsLabel?: string;
  billingCycle?: 'monthly' | 'annual';
  amountUsd?: number;
  message?: string;
}

interface AuthContextValue {
  user: User | null;
  unverifiedUser: User | null;
  authReady: boolean;
  isAdmin: boolean;
  isUnlimitedFree: boolean;
  account: BackendAccount | null;
  storageMb: number;
  transactions: CreditTransactionItem[];
  invoices: InvoiceItem[];
  geminiConfigured: boolean;
  emailVerified: boolean;
  consentedMarketing: boolean;
  etbExchangeRate: number;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  openAuthModal: (initialView?: AuthModalView, onAfterLogin?: () => void) => void;
  closeAuthModal: () => void;
  logout: () => Promise<void>;
  refreshBilling: () => Promise<void>;
  openPaymentModal: (opts?: OpenPaymentModalOptions) => void;
  closePaymentModal: () => void;
  requireCreditsOrPromptPayment: (requiredCredits?: number, actionLabel?: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [unverifiedUser, setUnverifiedUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [backendUnlimitedFree, setBackendUnlimitedFree] = useState(false);
  const [account, setAccount] = useState<BackendAccount | null>(null);
  const [storageMb, setStorageMb] = useState(0);
  const [transactions, setTransactions] = useState<CreditTransactionItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const [consentedMarketing, setConsentedMarketing] = useState(false);
  const [etbExchangeRate, setEtbExchangeRate] = useState(125);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalView, setAuthModalView] = useState<AuthModalView>('login');
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const suppressNextAuthChangeRef = useRef(false);
  const pendingAfterLoginRef = useRef<(() => void) | null>(null);

  const [paymentModal, setPaymentModal] = useState<PaymentModalContext>({
    open: false,
    reason: 'plan_upgrade',
  });

  const isUnlimitedFree =
    Boolean(user?.email && user.email.trim().toLowerCase() === UNLIMITED_FREE_EMAIL) ||
    backendUnlimitedFree;

  const refreshBilling = async () => {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) return;
    try {
      const data = await apiFetch<{
        account: BackendAccount;
        unlimitedFree?: boolean;
        isAdmin: boolean;
        storageMb: number;
        transactions: CreditTransactionItem[];
        invoices: InvoiceItem[];
        geminiConfigured: boolean;
        emailVerified?: boolean;
        consentedMarketing?: boolean;
        etbExchangeRate?: number;
      }>('/api/billing/me');
      setAccount(data.account);
      setBackendUnlimitedFree(Boolean(data.unlimitedFree));
      setIsAdmin(false);
      setStorageMb(data.storageMb);
      setTransactions(data.transactions);
      setInvoices(data.invoices);
      setGeminiConfigured(data.geminiConfigured);
      setEmailVerified(Boolean(data.emailVerified || current.emailVerified));
      setConsentedMarketing(Boolean(data.consentedMarketing));
      if (data.etbExchangeRate) setEtbExchangeRate(data.etbExchangeRate);
    } catch (err) {
      console.error('Failed to sync billing state:', err);
    }
  };

  useEffect(() => {
    registerPaymentRequiredListener(({ message }) => {
      if ((auth.currentUser?.email || '').trim().toLowerCase() === UNLIMITED_FREE_EMAIL) {
        return;
      }
      setPaymentModal({
        open: true,
        reason: 'create_gate',
        planId: 'creator',
        billingCycle: 'monthly',
        message:
          message ||
          'Insufficient balance to continue creating. Select a plan and click Pay Now to unlock instant AI credits.',
      });
    });
    return () => registerPaymentRequiredListener(null);
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (suppressNextAuthChangeRef.current) {
        return;
      }

      if (firebaseUser && !firebaseUser.emailVerified) {
        // Block workspace entry and DB/Storage saves until email is verified
        setUser(null);
        setUnverifiedUser(firebaseUser);
        setAccount(null);
        setIsAdmin(false);
        setEmailVerified(false);
        setEmailNotice(firebaseUser.email || null);
        setAuthModalView('verification_blocked');
        setAuthModalOpen(true);
        setAuthReady(true);
        return;
      }

      setUnverifiedUser(null);
      setUser(firebaseUser);
      if (firebaseUser && firebaseUser.emailVerified) {
        setEmailVerified(true);
        try {
          await ensureUserProfileDoc({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName:
              firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Creator',
            photoUrl: firebaseUser.photoURL || '',
          });
        } catch (err) {
          console.error('Profile sync pending Firestore rules/setup:', err);
        }
        await refreshBilling();
        setAuthModalOpen(false);
        const cb = pendingAfterLoginRef.current;
        pendingAfterLoginRef.current = null;
        if (cb) cb();
      } else {
        setAccount(null);
        setBackendUnlimitedFree(false);
        setIsAdmin(false);
        setEmailVerified(false);
        setTransactions([]);
        setInvoices([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const openAuthModal = (initialView: AuthModalView = 'login', onAfterLogin?: () => void) => {
    if (onAfterLogin) {
      pendingAfterLoginRef.current = onAfterLogin;
    }
    setAuthError(null);
    if (unverifiedUser) {
      setEmailNotice(unverifiedUser.email || null);
      setAuthModalView('verification_blocked');
    } else {
      setAuthModalView(initialView);
    }
    setAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    if (authModalView === 'verification_blocked' && unverifiedUser) {
      return;
    }
    pendingAfterLoginRef.current = null;
    setAuthModalOpen(false);
  };

  const formatAuthError = (err: unknown, fallback: string): string => {
    const msg = err instanceof Error ? err.message : fallback;
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not enabled on this Firebase project yet. Use "Continue with Google" below or enable Email/Password in Firebase Console > Authentication.';
    }
    if (msg.includes('auth/popup-blocked')) {
      return 'Your browser blocked the sign-in popup. Allow popups for this site and try "Continue with Google" again.';
    }
    return msg;
  };

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(formatAuthError(err, 'Sign-in cancelled or failed.'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await cred.user.reload();
      if (!cred.user.emailVerified) {
        setUser(null);
        setUnverifiedUser(cred.user);
        setEmailNotice(cred.user.email || email);
        setAuthModalView('verification_blocked');
        setAuthModalOpen(true);
        return;
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'Email sign-in failed.'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignUp = async (name: string, email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    suppressNextAuthChangeRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name) {
        await updateProfile(cred.user, { displayName: name });
      }
      await sendEmailVerification(cred.user);
      // Requirement: do NOT login after sign up — immediately sign out and prompt verification email check
      await signOut(auth);
      setUser(null);
      setUnverifiedUser(null);
      setEmailNotice(email);
      setAuthModalView('check_email');
      setAuthModalOpen(true);
    } catch (err) {
      setAuthError(formatAuthError(err, 'Account creation failed.'));
    } finally {
      suppressNextAuthChangeRef.current = false;
      setSigningIn(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser) return;
    setSigningIn(true);
    setAuthError(null);
    try {
      await sendEmailVerification(unverifiedUser);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleRecheckVerification = async () => {
    if (!unverifiedUser) return;
    setSigningIn(true);
    setAuthError(null);
    try {
      await unverifiedUser.reload();
      const refreshed = auth.currentUser;
      if (refreshed && refreshed.emailVerified) {
        await refreshed.getIdToken(true);
        setUnverifiedUser(null);
        setUser(refreshed);
        setEmailVerified(true);
        try {
          await ensureUserProfileDoc({
            uid: refreshed.uid,
            email: refreshed.email || '',
            displayName: refreshed.displayName || refreshed.email?.split('@')[0] || 'Creator',
            photoUrl: refreshed.photoURL || '',
          });
        } catch (err) {
          console.error('Profile sync failed:', err);
        }
        await refreshBilling();
        setAuthModalOpen(false);
        const cb = pendingAfterLoginRef.current;
        pendingAfterLoginRef.current = null;
        if (cb) cb();
      } else {
        setAuthError(
          'Your email is still marked as unverified. Click the verification link in your inbox, then press this button again.'
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Verification check failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordReset = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  const logout = async () => {
    await signOut(auth);
    setUser(null);
    setUnverifiedUser(null);
    setAccount(null);
    setBackendUnlimitedFree(false);
    setIsAdmin(false);
    setEmailVerified(false);
    setAuthModalOpen(false);
  };

  const openPaymentModal = (opts: OpenPaymentModalOptions = {}) => {
    if (isUnlimitedFree && opts.reason === 'create_gate') {
      return;
    }
    setPaymentModal({
      open: true,
      reason: opts.reason || 'plan_upgrade',
      planId: opts.planId,
      planName: opts.planName,
      priceLabel: opts.priceLabel,
      creditsLabel: opts.creditsLabel,
      billingCycle: opts.billingCycle,
      amountUsd: opts.amountUsd,
      message: opts.message,
    });
  };

  const closePaymentModal = () => {
    setPaymentModal((prev) => ({ ...prev, open: false }));
  };

  const requireCreditsOrPromptPayment = (requiredCredits = 1, actionLabel = 'create this campaign'): boolean => {
    if (!user) {
      openAuthModal('login');
      return false;
    }
    if (isUnlimitedFree) {
      return true;
    }
    const balance = account?.creditsBalance ?? 0;
    if (balance <= 0 || balance < requiredCredits) {
      openPaymentModal({
        reason: 'create_gate',
        planId: 'creator',
        billingCycle: 'monthly',
        message:
          balance <= 0
            ? `Insufficient balance (0 credits remaining). Pay now via PayPal to ${actionLabel}.`
            : `Insufficient balance (${balance} credits available, ${requiredCredits} credits required). Pay now to top up or upgrade and continue.`,
      });
      return false;
    }
    return true;
  };

  const handleConfirmPayPalPaid = async (opts: {
    plan?: string;
    packId?: string;
    billingCycle?: 'monthly' | 'annual';
    paypalRef?: string;
  }) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    await apiFetch('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({
        plan: opts.plan,
        billingCycle: opts.billingCycle || 'monthly',
        packId: opts.packId,
        idempotencyKey: opts.paypalRef ? `paypal_${opts.paypalRef}` : undefined,
      }),
    });
    await refreshBilling();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        unverifiedUser,
        authReady,
        isAdmin,
        isUnlimitedFree,
        account,
        storageMb,
        transactions,
        invoices,
        geminiConfigured,
        emailVerified,
        consentedMarketing,
        etbExchangeRate,
        signingIn,
        authError,
        signInWithGoogle,
        openAuthModal,
        closeAuthModal,
        logout,
        refreshBilling,
        openPaymentModal,
        closePaymentModal,
        requireCreditsOrPromptPayment,
      }}
    >
      {children}
      <AuthModal
        open={authModalOpen}
        view={authModalView}
        emailNotice={emailNotice}
        authError={authError}
        signingIn={signingIn}
        onChangeView={(v) => {
          setAuthError(null);
          setAuthModalView(v);
        }}
        onClose={closeAuthModal}
        onGoogleSignIn={signInWithGoogle}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onResendVerification={handleResendVerification}
        onRecheckVerification={handleRecheckVerification}
        onPasswordReset={handlePasswordReset}
        onSignOutUnverified={logout}
      />
      <PayPalPaymentModal
        modal={paymentModal}
        currentPlan={account?.plan || 'free'}
        creditsBalance={account?.creditsBalance ?? 0}
        onClose={closePaymentModal}
        onConfirmPaid={user ? handleConfirmPayPalPaid : undefined}
      />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#040C1E] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full glass-surface rounded-2xl p-8 space-y-4">
            <h2 className="text-xl font-bold text-[#F4B400]">Something went wrong</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              The studio encountered an error while loading this view. Reloading usually resolves transient issues.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-gold px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
