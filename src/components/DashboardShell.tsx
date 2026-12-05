import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CreditCard,
  Edit3,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Mic,
  Palette,
  Search,
  Settings,
  Share2,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AdvrtLogo } from './AdvrtLogo.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import {
  BrandKitDoc,
  ProjectDoc,
  subscribeUserBrandKits,
  subscribeUserProjects,
} from '../lib/firestoreRepo.ts';
import { VideoStudio } from './studios/VideoStudio.tsx';
import {
  ImageStudioView,
  ProductAdStudioView,
  SocialAdsStudioView,
} from './studios/ImageAndProductStudio.tsx';
import {
  LogoMakerStudioView,
  PosterBannerStudioView,
} from './studios/PosterBannerLogoStudio.tsx';
import {
  MarketingAssistantView,
  ScriptWriterStudioView,
  VoiceAndMusicStudioView,
} from './studios/AudioScriptMarketingStudio.tsx';
import {
  BillingAndCreditsView,
  BrandKitView,
  DashboardHomeView,
  ProjectsAndDownloadsView,
  SettingsAndHelpView,
  TemplatesMarketplaceView,
  WorkspaceSection,
} from './studios/WorkspaceViews.tsx';
import { AdvertiserPortalView } from './studios/AdvertiserPortalView.tsx';
import { SeoPlatformView } from './studios/SeoPlatformView.tsx';

interface NavGroup {
  label: string;
  items: Array<{
    id: WorkspaceSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const BASE_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'projects', label: 'My Projects & Downloads', icon: FolderOpen },
      { id: 'templates', label: 'Templates Marketplace', icon: LayoutGrid },
      { id: 'brandkit', label: 'Brand Kit', icon: Palette },
    ],
  },
  {
    label: 'AI Production Studios',
    items: [
      { id: 'video', label: 'AI Video Studio (60–180s)', icon: Film },
      { id: 'image', label: 'AI Image Studio', icon: ImageIcon },
      { id: 'poster', label: 'Poster Designer', icon: Layers },
      { id: 'banner', label: 'Banner Designer', icon: Sparkles },
      { id: 'logo', label: 'AI Logo Maker', icon: Palette },
      { id: 'product', label: 'Product Advertisement', icon: Upload },
      { id: 'social', label: 'Social Media Ads', icon: Share2 },
      { id: 'script', label: 'AI Script Writer', icon: Edit3 },
      { id: 'voice', label: 'AI Voiceover & Music', icon: Mic },
      { id: 'marketing', label: 'AI Marketing Assistant', icon: Megaphone },
    ],
  },
  {
    label: 'Growth & Distribution',
    items: [
      { id: 'advertiser', label: 'Advertiser Portal', icon: Megaphone },
      { id: 'seo', label: 'SEO & ASO Studio', icon: Search },
    ],
  },
  {
    label: 'Account',
    items: [
      { id: 'billing', label: 'Subscription & Credits', icon: CreditCard },
      { id: 'settings', label: 'Settings & Help', icon: Settings },
    ],
  },
];

export function DashboardShell({
  initialSection = 'dashboard',
  initialSeedPrompt,
  onBackToLanding,
  onOpenDownloadCenter,
}: {
  initialSection?: WorkspaceSection;
  initialSeedPrompt?: string;
  onBackToLanding: () => void;
  onOpenDownloadCenter?: () => void;
}) {
  const { user, account, logout } = useAuth();
  const [activeSection, setActiveSection] = useState<WorkspaceSection>(initialSection);
  const [seedPrompt, setSeedPrompt] = useState<string | undefined>(initialSeedPrompt);
  const [seedScript, setSeedScript] = useState<string | undefined>(undefined);
  const [activeVideoJobId, setActiveVideoJobId] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<ProjectDoc[]>([]);
  const [brandKits, setBrandKits] = useState<BrandKitDoc[]>([]);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (initialSeedPrompt) setSeedPrompt(initialSeedPrompt);
  }, [initialSeedPrompt]);

  useEffect(() => {
    if (!user) return;
    const unsubProjects = subscribeUserProjects(user.uid, setProjects);
    const unsubKits = subscribeUserBrandKits(user.uid, setBrandKits);
    return () => {
      unsubProjects();
      unsubKits();
    };
  }, [user]);

  const navigate = (section: WorkspaceSection, nextSeed?: string) => {
    setActiveSection(section);
    if (nextSeed !== undefined) setSeedPrompt(nextSeed);
    if (section !== 'video') setActiveVideoJobId(undefined);
    setMobileMenuOpen(false);
  };

  const openVideoJob = (jobId: string) => {
    setActiveVideoJobId(jobId);
    setActiveSection('video');
    setMobileMenuOpen(false);
  };

  const navGroups: NavGroup[] = BASE_NAV_GROUPS;

  const activeTitle =
    navGroups.flatMap((g) => g.items).find((item) => item.id === activeSection)?.label ||
    'Advrt Verse AI';

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToLanding}
          className="cursor-pointer text-left"
          title="Return to homepage"
        >
          <AdvrtLogo size="sm" showWordmark showTagline={false} />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {group.label}
            </p>
            {group.items.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F4B400] text-[#040C1E] font-bold'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="rounded-xl bg-[#040C1E] border border-white/10 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 capitalize">{account?.plan || 'free'} Plan</span>
            <span className="font-mono-num font-bold text-[#F4B400]">
              {account?.creditsBalance ?? 0} cr
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('billing')}
            className="mt-2 w-full py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-white cursor-pointer"
          >
            Upgrade / Add Credits
          </button>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#040C1E] text-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[264px] shrink-0 flex-col bg-[#06122E] border-r border-white/10 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#06122E] border-r border-white/10 h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#040C1E]/90 backdrop-blur-md px-4 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-white/5 text-white cursor-pointer shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="font-display font-bold text-base lg:text-lg text-white truncate">
              {activeTitle}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {onOpenDownloadCenter && (
              <button
                type="button"
                onClick={onOpenDownloadCenter}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 whitespace-nowrap cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#F4B400]" />
                Download App
              </button>
            )}
            <button
              type="button"
              onClick={onBackToLanding}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Homepage
            </button>

            <button
              type="button"
              onClick={() => navigate('billing')}
              className="px-3.5 py-1.5 rounded-lg bg-[#F4B400]/15 border border-[#F4B400]/40 text-xs font-mono-num font-bold text-[#F4B400] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {account?.creditsBalance ?? 0} Credits
            </button>

            <button
              type="button"
              onClick={() => navigate('settings')}
              className="w-8 h-8 rounded-full bg-[#0B2D6B] border border-white/20 flex items-center justify-center text-xs font-bold text-white shrink-0 cursor-pointer"
              title={user?.email || 'Account Settings'}
            >
              {(account?.displayName || user?.displayName || 'A').slice(0, 1).toUpperCase()}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardHomeView
              projects={projects}
              brandKits={brandKits}
              onNavigate={navigate}
              onOpenVideoJob={openVideoJob}
            />
          )}
          {activeSection === 'video' && (
            <VideoStudio
              brandKits={brandKits}
              seedPrompt={seedPrompt}
              seedScript={seedScript}
              initialJobId={activeVideoJobId}
            />
          )}
          {activeSection === 'image' && (
            <ImageStudioView brandKits={brandKits} seedPrompt={seedPrompt} />
          )}
          {activeSection === 'poster' && (
            <PosterBannerStudioView mode="poster" brandKits={brandKits} seedPrompt={seedPrompt} />
          )}
          {activeSection === 'banner' && (
            <PosterBannerStudioView mode="banner" brandKits={brandKits} seedPrompt={seedPrompt} />
          )}
          {activeSection === 'logo' && <LogoMakerStudioView brandKits={brandKits} />}
          {activeSection === 'product' && (
            <ProductAdStudioView
              brandKits={brandKits}
              onLaunchVideoWithPrompt={(prompt) => {
                setSeedPrompt(prompt);
                setActiveSection('video');
              }}
            />
          )}
          {activeSection === 'social' && <SocialAdsStudioView brandKits={brandKits} />}
          {activeSection === 'script' && (
            <ScriptWriterStudioView
              onSendScriptToVideo={(scriptText) => {
                setSeedScript(scriptText);
                setActiveSection('video');
              }}
            />
          )}
          {activeSection === 'voice' && <VoiceAndMusicStudioView />}
          {activeSection === 'marketing' && <MarketingAssistantView />}
          {activeSection === 'templates' && (
            <TemplatesMarketplaceView
              onUseTemplate={(section, tmplPrompt) => navigate(section, tmplPrompt)}
            />
          )}
          {activeSection === 'projects' && (
            <ProjectsAndDownloadsView
              projects={projects}
              onOpenVideoJob={openVideoJob}
              onNavigate={navigate}
            />
          )}
          {activeSection === 'brandkit' && <BrandKitView brandKits={brandKits} />}
          {activeSection === 'billing' && <BillingAndCreditsView />}
          {activeSection === 'settings' && (
            <SettingsAndHelpView projects={projects} brandKits={brandKits} />
          )}
          {activeSection === 'advertiser' && <AdvertiserPortalView />}
          {activeSection === 'seo' && <SeoPlatformView />}
        </main>
      </div>
    </div>
  );
}
