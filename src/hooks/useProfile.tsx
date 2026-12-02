import { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { supabase, type Profile } from '@/lib/supabase';
import { getOrCreateProfile, claimMining, miningClaimProfilePatch } from '@/lib/api';
import { initTelegram, getTGUser } from '@/lib/telegram';

type ProfileContextValue = {
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => void;
  miningRate: number;
};

const FREE_MINING_RATE = 0.05 / 24;

async function creditBackgroundMining(profile: Profile): Promise<Profile> {
  if (!profile.wallet_address) return profile;
  const result = await Promise.race([
    claimMining(profile.id, profile.tg_id).catch(() => null),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1000)),
  ]);
  return result ? { ...profile, ...miningClaimProfilePatch(result) } : profile;
}

async function fetchMiningRate(planId: string | null | undefined): Promise<number> {
  if (!planId) return FREE_MINING_RATE;
  const { data } = await supabase
    .from('investment_plans')
    .select('mining_rate')
    .eq('id', planId)
    .maybeSingle();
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
          const [credited, rate] = await Promise.all([creditBackgroundMining(p), fetchMiningRate(p.plan_id)]);
          hasProfileRef.current = true;
          setMiningRate(rate);
          setProfile(credited);
          setError(null);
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

  return (
    <ProfileContext.Provider value={{ profile, loading, error, refresh, updateProfile, miningRate }}>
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
