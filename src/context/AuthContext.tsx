import React, { Component, createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider, testFirestoreConnection } from '../lib/firebase.ts';
import { apiFetch } from '../lib/api.ts';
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

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  account: BackendAccount | null;
  storageMb: number;
  transactions: CreditTransactionItem[];
  invoices: InvoiceItem[];
  geminiConfigured: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshBilling: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [account, setAccount] = useState<BackendAccount | null>(null);
  const [storageMb, setStorageMb] = useState(0);
  const [transactions, setTransactions] = useState<CreditTransactionItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshBilling = async () => {
    if (!auth.currentUser) return;
    try {
      const data = await apiFetch<{
        account: BackendAccount;
        isAdmin: boolean;
        storageMb: number;
        transactions: CreditTransactionItem[];
        invoices: InvoiceItem[];
        geminiConfigured: boolean;
      }>('/api/billing/me');
      setAccount(data.account);
      setIsAdmin(data.isAdmin);
      setStorageMb(data.storageMb);
      setTransactions(data.transactions);
      setInvoices(data.invoices);
      setGeminiConfigured(data.geminiConfigured);
    } catch (err) {
      console.error('Failed to sync billing state:', err);
    }
  };

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          await ensureUserProfileDoc({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Creator',
            photoUrl: firebaseUser.photoURL || '',
          });
        } catch (err) {
          console.error('Profile sync failed:', err);
        }
        await refreshBilling();
      } else {
        setAccount(null);
        setIsAdmin(false);
        setTransactions([]);
        setInvoices([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setUser(null);
    setAccount(null);
    setIsAdmin(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        account,
        storageMb,
        transactions,
        invoices,
        geminiConfigured,
        signingIn,
        authError,
        signInWithGoogle,
        logout,
        refreshBilling,
      }}
    >
      {children}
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
