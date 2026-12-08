import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { ProfileProvider, useProfile } from '@/hooks/useProfile';
import { WalletProvider, useWallet } from '@/hooks/useWallet';
import { LanguageProvider, useLanguage } from '@/hooks/useLanguage';
import { SoundProvider } from '@/hooks/useSound';
import { ThemeProvider } from '@/hooks/useTheme';
import { translateApiError } from '@/lib/localizeDynamic';
import { BottomNav } from '@/components/BottomNav';
import type { Screen } from '@/components/BottomNav';
import { DesktopSidebar } from '@/components/DesktopSidebar';
import { DashboardScreen } from '@/screens/DashboardScreen';

const MiningScreen = lazy(() => import('@/screens/MiningScreen').then((m) => ({ default: m.MiningScreen })));
const EarningsScreen = lazy(() => import('@/screens/EarningsScreen').then((m) => ({ default: m.EarningsScreen })));
const TasksScreen = lazy(() => import('@/screens/TasksScreen').then((m) => ({ default: m.TasksScreen })));
const ReferralsScreen = lazy(() => import('@/screens/ReferralsScreen').then((m) => ({ default: m.ReferralsScreen })));
const RewardsScreen = lazy(() => import('@/screens/RewardsScreen').then((m) => ({ default: m.RewardsScreen })));
const SpinScreen = lazy(() => import('@/screens/SpinScreen').then((m) => ({ default: m.SpinScreen })));
const DepositScreen = lazy(() => import('@/screens/DepositScreen').then((m) => ({ default: m.DepositScreen })));
const WithdrawScreen = lazy(() => import('@/screens/WithdrawScreen').then((m) => ({ default: m.WithdrawScreen })));
const SwapScreen = lazy(() => import('@/screens/SwapScreen').then((m) => ({ default: m.SwapScreen })));
const SettingsScreen = lazy(() => import('@/screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));
const NotificationsScreen = lazy(() => import('@/screens/NotificationsScreen').then((m) => ({ default: m.NotificationsScreen })));
const FaqScreen = lazy(() => import('@/screens/FaqScreen').then((m) => ({ default: m.FaqScreen })));
const SupportScreen = lazy(() => import('@/screens/SupportScreen').then((m) => ({ default: m.SupportScreen })));
const AdminScreen = lazy(() => import('@/screens/AdminScreen').then((m) => ({ default: m.AdminScreen })));
import { XevionBrandLockup, XevionLogo } from '@/components/Logo';
import { BrandIntroOverlay } from '@/components/xevion/BrandIntroOverlay';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { APP_CONFIG, getBotHandle } from '@/lib/config';
import { getInitData, isInsideTelegram, openTelegramLink } from '@/lib/telegram';
import {
  claimMining,
  fetchInvestmentPlanById,
  invalidateInvestmentPlansCache,
  miningClaimProfilePatch,
  miningClaimRate,
  retryPendingDeposits,
} from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { dispatchPlansChangedEvent } from '@/hooks/usePlanRefreshSignal';
import { useInterval } from '@/hooks/useInterval';
import { Info } from 'lucide-react';

function isAdminRoute(): boolean {
  return typeof window !== 'undefined' && window.location.hash.replace(/^#\/?/, '') === 'admin';
}

function initialScreen(): Screen {
  if (typeof window === 'undefined') return 'dashboard';
  const route = window.location.hash.replace(/^#\/?/, '').split('?')[0] as Screen;
  const validScreens: Screen[] = [
    'dashboard', 'mining', 'earnings', 'tasks', 'referrals', 'rewards', 'spin',
    'deposit', 'withdraw', 'swap', 'settings', 'notifications', 'faq', 'support',
  ];
  return validScreens.includes(route) ? route : 'dashboard';
}

const TAB_ORDER: Screen[] = ['dashboard', 'mining', 'earnings', 'tasks', 'referrals'];

function AppContent() {
  const { t } = useLanguage();
  const { profile, loading, error, refresh, updateProfile, syncMiningRate } = useProfile();
  const { connected } = useWallet();
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [transitionClass, setTransitionClass] = useState<string>('screen-enter');
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    if (isAdminRoute()) return false;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return true;
  });
  const [visitedScreens, setVisitedScreens] = useState<Screen[]>(() => [initialScreen()]);
  const [, setNavigationStack] = useState<Screen[]>([]);
  const [adminMode, setAdminMode] = useState(() => isAdminRoute());
  const [supportMessageId, setSupportMessageId] = useState<string | undefined>();
  const [focusWithdrawalId, setFocusWithdrawalId] = useState<string | undefined>();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const miningClaimedRef = useRef(false);
  const miningClaimInFlightRef = useRef(false);
  const lastResumeClaimAtRef = useRef(0);
  const pendingDepositCheckRef = useRef(false);
  const profileId = profile?.id;
  const telegramId = profile?.tg_id;
  const profilePlanId = profile?.plan_id;

  const doMiningClaim = useCallback(async () => {
    if (!profileId || telegramId === undefined || !connected || miningClaimInFlightRef.current) return;
    miningClaimInFlightRef.current = true;
    try {
      const result = await claimMining(profileId, telegramId);
      const patch = miningClaimProfilePatch(result);
      if (Object.keys(patch).length > 0) updateProfile(patch);
      const latestRate = miningClaimRate(result);
      if (latestRate !== null) syncMiningRate(latestRate);
    } finally {
      miningClaimInFlightRef.current = false;
    }
  }, [profileId, telegramId, connected, updateProfile, syncMiningRate]);

  useEffect(() => {
    miningClaimedRef.current = false;
    miningClaimInFlightRef.current = false;
    lastResumeClaimAtRef.current = 0;
  }, [telegramId]);

  useEffect(() => {
    if (!connected) {
      miningClaimedRef.current = false;
      miningClaimInFlightRef.current = false;
    }
  }, [connected]);

  // Claim mining immediately on connection or when the app returns to the foreground.
  useEffect(() => {
    if (!profileId || !connected || miningClaimedRef.current) return;
    miningClaimedRef.current = true;
    void doMiningClaim();
  }, [profileId, connected, doMiningClaim]);

  useEffect(() => {
    const claimOnResume = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeClaimAtRef.current < 2000) return;
      lastResumeClaimAtRef.current = now;
      void doMiningClaim();
    };

    window.addEventListener('focus', claimOnResume);
    window.addEventListener('pageshow', claimOnResume);
    document.addEventListener('visibilitychange', claimOnResume);
    return () => {
      window.removeEventListener('focus', claimOnResume);
      window.removeEventListener('pageshow', claimOnResume);
      document.removeEventListener('visibilitychange', claimOnResume);
    };
  }, [doMiningClaim]);

  useInterval(() => {
    if (document.visibilityState === 'visible') {
      void doMiningClaim();
    }
  }, profileId && connected ? 10000 : null);

  useEffect(() => {
    if (!profileId || adminMode) return;
    const handlePlansUpdate = () => {
      invalidateInvestmentPlansCache();
      dispatchPlansChangedEvent();
      if (connected) {
        void doMiningClaim();
      } else if (profilePlanId) {
        void fetchInvestmentPlanById(profilePlanId, true).then(({ data }) => {
          if (typeof data?.mining_rate === 'number') syncMiningRate(data.mining_rate);
        });
      }
    };

    const channel = supabase
      .channel('catalog-events')
      .on('broadcast', { event: 'plans:changed' }, handlePlansUpdate)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'investment_plans' },
        handlePlansUpdate,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profileId, profilePlanId, adminMode, connected, doMiningClaim, syncMiningRate]);

  const checkPendingDeposits = useCallback(async () => {
    if (!profileId || pendingDepositCheckRef.current) return;
    pendingDepositCheckRef.current = true;
    try {
      if (await retryPendingDeposits(profileId, telegramId ?? 0)) await refresh();
    } finally {
      pendingDepositCheckRef.current = false;
    }
  }, [profileId, telegramId, refresh]);

  useEffect(() => {
    pendingDepositCheckRef.current = false;
    void checkPendingDeposits();
  }, [profileId, checkPendingDeposits]);

  useInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkPendingDeposits();
    }
  }, profileId ? 30000 : null);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [screen]);

  useEffect(() => {
    const onHashChange = () => setAdminMode(isAdminRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    const match = hash.match(/bonus-grant=([0-9a-fA-F-]{36})/);
    if (match) {
      setVisitedScreens((visited) => (visited.includes('spin') ? visited : [...visited, 'spin']));
      setScreen('spin');
    }
  }, []);

  const navigate = (nextScreen: Screen) => {
    if (nextScreen === screen) return;
    if (connected && profileId) void doMiningClaim();
    const prevIdx = TAB_ORDER.indexOf(screen);
    const nextIdx = TAB_ORDER.indexOf(nextScreen);
    const isTab = nextIdx !== -1;

    if (prevIdx !== -1 && isTab) {
      setTransitionClass(nextIdx > prevIdx ? 'xvn-enter-right' : 'xvn-enter-left');
    } else if (isTab) {
      setTransitionClass('xvn-enter-left');
    } else {
      setTransitionClass('xvn-enter-depth');
    }

    setVisitedScreens((visited) => visited.includes(nextScreen) ? visited : [...visited, nextScreen]);
    if (isTab) {
      setNavigationStack([]);
    } else {
      setNavigationStack((stack) => [...stack, screen]);
    }
    setScreen(nextScreen);
  };

  const goBack = () => {
    setTransitionClass('xvn-enter-left');
    setNavigationStack((stack) => {
      const previousScreen = stack.length > 0 ? stack[stack.length - 1] : 'dashboard';
      setScreen(previousScreen);
      return stack.slice(0, -1);
    });
  };

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  const screenFallback = (
    <div className="min-h-[45vh] flex flex-col items-center justify-center gap-4 xvn-reveal">
      <XevionLoader size="lg" />
      <div className="relative h-1 w-24 overflow-hidden rounded-full bg-[var(--xvn-surface-inset)]">
        <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-xvn-teal via-xvn-volt to-xvn-teal animate-loading-sweep" />
      </div>
    </div>
  );

  const renderVisitedScreen = (target: Screen, content: React.ReactNode) => (
    <div className={screen === target ? `block ${transitionClass}` : 'hidden'}>
      {visitedScreens.includes(target) ? (
        target === 'dashboard' ? content : <Suspense fallback={screenFallback}>{content}</Suspense>
      ) : null}
    </div>
  );

  if (adminMode) {
    const exitAdmin = () => {
      window.location.hash = '';
      setAdminMode(false);
      invalidateInvestmentPlansCache();
      dispatchPlansChangedEvent();
      if (connected && profileId) {
        void doMiningClaim();
      } else {
        void refresh();
      }
    };
    return (
      <Suspense fallback={
        <div className="min-h-screen bg-gradient-animated flex flex-col items-center justify-center gap-3">
          <XevionLogo size={48} animated />
          <div className="relative h-1 w-24 overflow-hidden rounded-full bg-[var(--xvn-surface-inset)]">
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-xvn-teal via-xvn-volt to-xvn-teal animate-loading-sweep" />
          </div>
        </div>
      }>
        <AdminScreen onExit={exitAdmin} />
      </Suspense>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-animated flex flex-col items-center justify-center gap-5 px-6">
        <div className="relative flex items-center justify-center">
          <XevionLogo size={72} animated />
        </div>
        <div className="text-center">
          <p className="font-display text-2xl font-extrabold tracking-tight gradient-text">XEVION</p>
          <p className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-xvn-volt">
            {t.brand_tagline}
          </p>
        </div>
        <div className="relative h-1 w-32 overflow-hidden rounded-full bg-[var(--xvn-surface-inset)] border border-[var(--xvn-border)]">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-xvn-teal via-xvn-volt to-xvn-teal animate-loading-sweep shadow-xvn" />
        </div>
      </div>
    );
  }

  const inTelegram = isInsideTelegram();

  if (error || !profile) {
    const hasLaunchData = Boolean(getInitData());
    const showVerificationError = inTelegram && hasLaunchData && Boolean(error);
    const botUrl = APP_CONFIG.telegramBotUsername ? `https://t.me/${APP_CONFIG.telegramBotUsername}` : '';
    const botHandle = getBotHandle();

    return (
      <div className="min-h-screen bg-gradient-animated flex flex-col items-center justify-center gap-5 px-6 text-center">
        <XevionBrandLockup size={54} showTagline />
        <p className="text-gray-300 text-sm max-w-xs leading-relaxed">
          {showVerificationError
            ? translateApiError(error, t)
            : t.open_in_telegram.replace('{bot}', botHandle)}
        </p>
        {showVerificationError ? (
          <button
            type="button"
            onClick={() => void refresh()}
            className="btn-xvn-primary rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            {t.try_again}
          </button>
        ) : botUrl ? (
          <button
            type="button"
            onClick={() => openTelegramLink(botUrl)}
            className="btn-xvn-primary rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            {t.open_bot.replace('{bot}', botHandle)}
          </button>
        ) : null}
      </div>
    );
  }
  const showBottomNav = ['dashboard', 'mining', 'earnings', 'tasks', 'referrals'].includes(screen);

  return (
    <div className="bg-gradient-animated flex h-[100dvh] min-h-0 flex-col">
      {showIntro && <BrandIntroOverlay onComplete={handleIntroComplete} />}
      <DesktopSidebar current={screen} onNavigate={navigate} />
      <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain no-scrollbar lg:pl-64">
        {!inTelegram && (
          <div className="bg-xvn-teal/10 border-b border-xvn-teal/20 px-4 py-2 flex items-center gap-2 justify-center">
            <Info size={14} className="text-xvn-volt flex-shrink-0" />
            <p className="text-[11px] font-medium text-xvn-silver">{t.demo_mode_banner}</p>
          </div>
        )}
      {renderVisitedScreen('dashboard', <DashboardScreen onNavigate={navigate} isActive={screen === 'dashboard'} />)}
      {renderVisitedScreen('mining', <MiningScreen isActive={screen === 'mining'} />)}
      {renderVisitedScreen('earnings', <EarningsScreen onNavigate={navigate} isActive={screen === 'earnings'} />)}
      {renderVisitedScreen('tasks', <TasksScreen onNavigate={navigate} isActive={screen === 'tasks'} />)}
      {renderVisitedScreen('referrals', <ReferralsScreen isActive={screen === 'referrals'} />)}
      {renderVisitedScreen('rewards', <RewardsScreen onBack={goBack} />)}
      {renderVisitedScreen('spin', <SpinScreen onBack={goBack} isActive={screen === 'spin'} />)}
      {renderVisitedScreen('deposit', <DepositScreen onBack={goBack} isActive={screen === 'deposit'} />)}
      {renderVisitedScreen('withdraw', <WithdrawScreen onBack={goBack} focusRequestId={focusWithdrawalId} isActive={screen === 'withdraw'} />)}
      {renderVisitedScreen('swap', <SwapScreen onBack={goBack} isActive={screen === 'swap'} />)}
      {renderVisitedScreen('settings', <SettingsScreen onNavigate={navigate} onBack={goBack} />)}
      {renderVisitedScreen('notifications', <NotificationsScreen onBack={goBack} isActive={screen === 'notifications'} onOpenSupport={(messageId) => {
        navigate('support');
        if (messageId) setSupportMessageId(messageId);
      }} onOpenWithdrawal={(requestId) => {
        setFocusWithdrawalId(requestId);
        navigate('withdraw');
      }} onOpenSpin={() => {
        navigate('spin');
      }} onOpenDeposit={() => {
        navigate('deposit');
      }} onOpenReferrals={() => {
        navigate('referrals');
      }} />)}
      {renderVisitedScreen('faq', <FaqScreen onBack={goBack} onNavigate={navigate} isActive={screen === 'faq'} />)}
      {renderVisitedScreen('support', <SupportScreen onBack={goBack} focusMessageId={supportMessageId} />)}
      </div>
      {showBottomNav && (
        <div className="lg:hidden">
          <BottomNav current={screen} onNavigate={navigate} />
        </div>
      )}
    </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <SoundProvider>
          <ProfileProvider>
            <WalletProvider>
              <AppContent />
            </WalletProvider>
          </ProfileProvider>
        </SoundProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
