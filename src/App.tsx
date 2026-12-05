import React, { useEffect, useState } from 'react';
import { AdvrtLogo } from './components/AdvrtLogo.tsx';
import { DashboardShell } from './components/DashboardShell.tsx';
import { DownloadCenterPage } from './components/DownloadCenterPage.tsx';
import { EmailVerificationPage } from './components/EmailVerificationPage.tsx';
import { LandingPage, StudioDestination } from './components/LandingPage.tsx';
import { OfflineIndicator } from './components/PwaControls.tsx';
import { PrivateAdminPortal } from './components/admin/PrivateAdminPortal.tsx';
import { WorkspaceSection } from './components/studios/WorkspaceViews.tsx';
import { AuthProvider, ErrorBoundary, useAuth } from './context/AuthContext.tsx';

function AppRouter() {
  const { user, unverifiedUser, authReady, authError, openAuthModal } = useAuth();
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const [inWorkspace, setInWorkspace] = useState(false);
  const [targetSection, setTargetSection] = useState<WorkspaceSection>('dashboard');
  const [seedPrompt, setSeedPrompt] = useState<string | undefined>(undefined);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if ((!user || unverifiedUser) && inWorkspace) {
      setInWorkspace(false);
    }
  }, [user, unverifiedUser, inWorkspace]);

  const navigatePath = (nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#040C1E] text-white flex flex-col items-center justify-center gap-5 p-6">
        <AdvrtLogo size="lg" showWordmark showTagline />
        <p className="text-sm text-slate-400">Loading Advrt Verse AI Studio...</p>
      </div>
    );
  }

  // Dedicated Private Admin Route (/admin)
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return (
      <>
        <PrivateAdminPortal onExit={() => navigatePath('/')} />
        <OfflineIndicator />
      </>
    );
  }

  // Dedicated Multi-Device Download Center (/download)
  if (pathname === '/download') {
    return (
      <>
        <DownloadCenterPage onBackHome={() => navigatePath('/')} />
        <OfflineIndicator />
      </>
    );
  }

  // Dedicated Email Verification & Unsubscribe Routes
  if (pathname === '/verify-email') {
    return <EmailVerificationPage mode="verify" onDone={() => navigatePath('/')} />;
  }
  if (pathname === '/unsubscribe') {
    return <EmailVerificationPage mode="unsubscribe" onDone={() => navigatePath('/')} />;
  }

  const handleEnterStudio = (dest: StudioDestination, prompt?: string) => {
    setTargetSection(dest);
    setSeedPrompt(prompt);
    setInWorkspace(true);
  };

  if (user && !unverifiedUser && inWorkspace) {
    return (
      <>
        <DashboardShell
          initialSection={targetSection}
          initialSeedPrompt={seedPrompt}
          onBackToLanding={() => setInWorkspace(false)}
          onOpenDownloadCenter={() => navigatePath('/download')}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      {authError && !unverifiedUser && (
        <div className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl bg-[#071636] border border-red-500/40 p-4 text-xs text-red-200 shadow-2xl space-y-2">
          <p className="font-semibold text-white">Sign-in Notice</p>
          <p>{authError}</p>
          <button
            type="button"
            onClick={() => openAuthModal('login')}
            className="btn-gold px-3 py-1.5 rounded-lg font-bold cursor-pointer"
          >
            Open Sign-In
          </button>
        </div>
      )}
      <LandingPage
        onEnterStudio={handleEnterStudio}
        onOpenDownloadCenter={() => navigatePath('/download')}
      />
      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
