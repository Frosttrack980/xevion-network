import { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import type { Profile } from '@/lib/supabase';
import { getOrCreateProfile, getVerifiedProfileMiningRate, claimMining, miningClaimProfilePatch, miningClaimRate, fetchInvestmentPlanById, syncProfileTimeZoneIfNeeded } from '@/lib/api';
import { initTelegram, getTGUser } from '@/lib/telegram';

type ProfileContextValue = {
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => void;
  syncMiningRate: (rate: number) => void;
  miningRate: number;
};

const FREE_MINING_RATE = 0.05 / 24;

async function creditBackgroundMining(profile: Profile): Promise<{ profile: Profile; rate: number | null }> {
  if (!profile.wallet_address) return { profile, rate: null };
  const result = await Promise.race([
    claimMining(profile.id, profile.tg_id).catch(() => null),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1000)),
  ]);
  return {
    profile: result ? { ...profile, ...miningClaimProfilePatch(result) } : profile,
    rate: miningClaimRate(result),
  };
}

async function fetchMiningRate(planId: string | null | undefined): Promise<number> {
  if (!planId) return FREE_MINING_RATE;
  const { data } = await fetchInvestmentPlanById(planId, true);
  return typeof data?.mining_rate === 'number' ? data.mining_rate : FREE_MINING_RATE;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [miningRate, setMiningRate] = useState(FREE_MINING_RATE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const hasProfileRef = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    initTelegram();
    if (!hasProfileRef.current) {
      setLoading(true);
      setError(null);
    }

    const task = (async () => {
      try {
        const p = await Promise.race([
          getOrCreateProfile(),
          new Promise<null>((_, reject) => {
            window.setTimeout(() => reject(new Error('Telegram verification timed out. Please reopen AUREVIX from Telegram.')), 15000);
          }),
        ]);
        if (p?.is_banned) {
          hasProfileRef.current = false;
          setProfile(null);
          setError('This account has been banned. Contact support if you believe this is a mistake.');
        } else if (p) {
          const isInitialLoad = !hasProfileRef.current;
          const verifiedRate = getVerifiedProfileMiningRate(p.id);
          if (isInitialLoad) {
            hasProfileRef.current = true;
            setMiningRate(verifiedRate ?? FREE_MINING_RATE);
            setProfile(p);
            setError(null);
            setLoading(false);
            void Promise.all([
              creditBackgroundMining(p),
              verifiedRate !== null ? Promise.resolve(verifiedRate) : fetchMiningRate(p.plan_id),
            ]).then(([claimOutcome, fetchedRate]) => {
              const latestRate = claimOutcome.rate ?? fetchedRate;
              setMiningRate(latestRate);
              if (claimOutcome.profile !== p) {
                setProfile((prev) => (prev && prev.id === p.id ? {
                  ...prev,
                  balance: claimOutcome.profile.balance,
                  total_mined: claimOutcome.profile.total_mined,
                  last_mine_at: claimOutcome.profile.last_mine_at,
                } : prev));
              }
            });
          } else {
            const [claimOutcome, fetchedRate] = await Promise.all([
              creditBackgroundMining(p),
              verifiedRate !== null ? Promise.resolve(verifiedRate) : fetchMiningRate(p.plan_id),
            ]);
            hasProfileRef.current = true;
            setMiningRate(claimOutcome.rate ?? fetchedRate);
            setProfile(claimOutcome.profile);
            setError(null);
          }
        } else {
          hasProfileRef.current = false;
          setError('Could not load profile');
        }
      } catch (err) {
        hasProfileRef.current = false;
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setLoading(false);
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    initTelegram();
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const refreshForTelegramAccount = () => {
      if (refreshInFlightRef.current) return;
      const telegramUser = getTGUser();
      if (!telegramUser || telegramUser.id === profile?.tg_id) return;
      setLoading(true);
      void refresh();
    };

    window.addEventListener('focus', refreshForTelegramAccount);
    window.addEventListener('pageshow', refreshForTelegramAccount);
    document.addEventListener('visibilitychange', refreshForTelegramAccount);

    return () => {
      window.removeEventListener('focus', refreshForTelegramAccount);
      window.removeEventListener('pageshow', refreshForTelegramAccount);
      document.removeEventListener('visibilitychange', refreshForTelegramAccount);
    };
  }, [profile?.tg_id, refresh]);

  const updateProfile = useCallback((patch: Partial<Profile>) => {
    setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile;
  const profileId = profile?.id ?? null;
  const profileTgId = profile?.tg_id ?? null;
  const profileTimeZone = profile?.timezone ?? null;

  useEffect(() => {
    if (!profileId || profileTgId === null) return;
    let active = true;
    const syncTimeZone = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const currentProfile = profileRef.current;
      if (!currentProfile) return;
      void syncProfileTimeZoneIfNeeded(currentProfile).then((syncedTz) => {
        if (active && syncedTz && syncedTz !== currentProfile.timezone) {
          updateProfile({ timezone: syncedTz });
        }
      });
    };
    syncTimeZone();
    window.addEventListener('focus', syncTimeZone);
    window.addEventListener('pageshow', syncTimeZone);
    document.addEventListener('visibilitychange', syncTimeZone);
    const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
    tg?.onEvent?.('activated', syncTimeZone);
    const intervalId = window.setInterval(syncTimeZone, 2000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncTimeZone);
      window.removeEventListener('pageshow', syncTimeZone);
      document.removeEventListener('visibilitychange', syncTimeZone);
      tg?.offEvent?.('activated', syncTimeZone);
    };
  }, [profileId, profileTgId, profileTimeZone, updateProfile]);

  const syncMiningRate = useCallback((rate: number) => {
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0) return;
    setMiningRate((prev) => (prev === rate ? prev : rate));
  }, []);

  return (
    <ProfileContext.Provider value={{ profile, loading, error, refresh, updateProfile, syncMiningRate, miningRate }}>
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile() {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used within ProfileProvider');
  return ctx;
}

export function useTGUser() {
  return getTGUser();
}
