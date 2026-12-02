import React, { useEffect, useState } from 'react';
import { AdvrtLogo } from './components/AdvrtLogo.tsx';
import { DashboardShell } from './components/DashboardShell.tsx';
import { LandingPage, StudioDestination } from './components/LandingPage.tsx';
import { WorkspaceSection } from './components/studios/WorkspaceViews.tsx';
import { AuthProvider, ErrorBoundary, useAuth } from './context/AuthContext.tsx';

function AppRouter() {
  const { user, authReady, authError, signInWithGoogle } = useAuth();
  const [inWorkspace, setInWorkspace] = useState(false);
  const [targetSection, setTargetSection] = useState<WorkspaceSection>('dashboard');
  const [seedPrompt, setSeedPrompt] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!user && inWorkspace) {
      setInWorkspace(false);
    }
  }, [user, inWorkspace]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#040C1E] text-white flex flex-col items-center justify-center gap-5 p-6">
        <AdvrtLogo size="lg" showWordmark showTagline />
        <p className="text-sm text-slate-400">Loading Advrt Verse AI Studio...</p>
      </div>
    );
  }

  const handleEnterStudio = (dest: StudioDestination, prompt?: string) => {
    setTargetSection(dest);
    setSeedPrompt(prompt);
    setInWorkspace(true);
  };

  if (user && inWorkspace) {
    return (
      <DashboardShell
        initialSection={targetSection}
        initialSeedPrompt={seedPrompt}
        onBackToLanding={() => setInWorkspace(false)}
      />
    );
  }

  return (
    <>
      {authError && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl bg-[#071636] border border-red-500/40 p-4 text-xs text-red-200 shadow-2xl space-y-2">
          <p className="font-semibold text-white">Sign-in Notice</p>
          <p>{authError}</p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="btn-gold px-3 py-1.5 rounded-lg font-bold cursor-pointer"
          >
            Try Sign-In Again
          </button>
        </div>
      )}
      <LandingPage onEnterStudio={handleEnterStudio} />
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
