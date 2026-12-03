import { createContext, useContext, useCallback, useEffect, useState, useRef, useMemo } from 'react';
import { TonConnectUIProvider, useTonConnectUI, useTonAddress, useTonWallet } from '@tonconnect/ui-react';
import type { SendTransactionRequest } from '@tonconnect/ui-react';
import { TonConnect } from '@tonconnect/sdk';
import { useProfile } from '@/hooks/useProfile';
import { connectWallet, disconnectWallet } from '@/lib/api';
import { toUserFriendlyAddress } from '@/lib/format';
import { APP_CONFIG } from '@/lib/config';
import { isDemoMode } from '@/lib/telegram';
import bundledWalletsV2 from '@/lib/walletsV2Fallback.json';

type WalletContextValue = {
  connected: boolean;
  walletAddress: string | null;
  rawAddress: string | null;
  connecting: boolean;
  walletError: string | null;
  needsReconnect: boolean;
  clearWalletError: () => void;
  connect: () => void;
  disconnect: () => void;
  sendTransaction: (tx: SendTransactionRequest) => Promise<{ boc: string } | null>;
};

const WalletContext = createContext<WalletContextValue | null>(null);

const OFFICIAL_MANIFEST_URL = 'https://aurevix-app.pages.dev/tonconnect-manifest.json';
const MANIFEST_URL = APP_CONFIG.tonConnectManifestUrl || OFFICIAL_MANIFEST_URL;
const WALLETS_LIST_URL = 'https://config.ton.org/wallets-v2.json';
const STAGING_WALLETS_LIST_URL =
  'https://raw.githubusercontent.com/ton-connect/wallets-list-staging/refs/heads/main/wallets-v2.json';
const LOCAL_WALLETS_LIST_URL =
  typeof window !== 'undefined' ? `${window.location.origin}/wallets-v2.json` : '/wallets-v2.json';

function shouldUseLocalWalletsList(): boolean {
  if (typeof window === 'undefined') return false;
  return isDemoMode() || window.location.hostname.endsWith('.run.app');
}

function createBundledWalletsResponse(): Response {
  return new Response(JSON.stringify(bundledWalletsV2), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function seedConnectorWalletsList(connector: TonConnect): void {
  const walletsManager = (connector as unknown as {
    walletsList?: {
      walletsListDTOCache?: Promise<unknown> | null;
      walletsListDTOCacheCreationTimestamp?: number | null;
      fetchWalletsListFromSource?: () => Promise<unknown>;
    };
  }).walletsList;
  if (!walletsManager) return;
  walletsManager.walletsListDTOCache = Promise.resolve(bundledWalletsV2);
  walletsManager.walletsListDTOCacheCreationTimestamp = Date.now();
  walletsManager.fetchWalletsListFromSource = async () => bundledWalletsV2;
}

let fetchPatched = false;
function ensureTonConnectWalletsFallback() {
  if (fetchPatched || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  fetchPatched = true;
  const originalFetch = window.fetch.bind(window);
  const wrappedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    if (url === WALLETS_LIST_URL || url === STAGING_WALLETS_LIST_URL || url === LOCAL_WALLETS_LIST_URL) {
      if (shouldUseLocalWalletsList()) {
        return createBundledWalletsResponse();
      }
      try {
        const response = await originalFetch(input, init);
        if (response.ok) return response;
      } catch {
        // Fall back to the bundled same-origin wallets list when config.ton.org is unreachable.
      }
      try {
        const localResponse = await originalFetch(LOCAL_WALLETS_LIST_URL);
        if (localResponse.ok) return localResponse;
      } catch {
        // Fall back to the in-memory bundled wallets list if same-origin fetch also fails.
      }
      return createBundledWalletsResponse();
    }
    return originalFetch(input, init);
  };

  try {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!descriptor || ('writable' in descriptor && descriptor.writable)) {
      window.fetch = wrappedFetch;
    } else if (descriptor.configurable) {
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        enumerable: descriptor.enumerable ?? true,
        writable: true,
        value: wrappedFetch,
      });
    }
  } catch {
    // Ignore environments where window.fetch cannot be overridden.
  }
}
ensureTonConnectWalletsFallback();

function WalletProviderInner({ children }: { children: React.ReactNode }) {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const rawAddress = useTonAddress(false);
  const { profile, refresh } = useProfile();
  const [connecting, setConnecting] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const lastSavedConnection = useRef<{ profileId: string; address: string } | null>(null);
  const connectRequested = useRef(false);

  const tonConnected = !!wallet;
  const tonRawAddress = rawAddress || null;

  // Determine whether the live TonConnect session belongs to THIS profile.
  // TonConnect stores its session in localStorage, shared across all Telegram
  // accounts on the same device.  When user B connects a wallet, it overwrites
  // user A's TonConnect session.  When user A returns, TonConnect will report
  // user B's wallet (or no wallet).  In that case we must NOT treat the
  // TonConnect session as this profile's wallet — the database is the source
  // of truth for whether this profile has a wallet connected.
  const tonSessionMatchesProfile =
    tonConnected &&
    !!profile?.wallet_address &&
    tonRawAddress === profile.wallet_address;

  // A profile is "connected" when it has a wallet saved in the database. The
  // database is the source of truth — TonConnect keeps a single live wallet
  // session per device, shared across every Telegram account on this origin,
  // so only one profile can have a matching live session at a time. We must
  // NOT report other profiles as disconnected just because the live session
  // currently belongs to a different account; their saved wallet is still
  // valid and mining/claims continue to work.
  const connected = !!profile?.wallet_address;

  // The profile has a wallet saved, but the live TonConnect session belongs to
  // a different account (or is absent). The user must reconnect before they
  // can send on-chain transactions, but mining and other DB-backed features
  // keep working.
  const needsReconnect = connected && !tonSessionMatchesProfile;

  // Prefer the live TonConnect address when it matches; otherwise fall back to
  // the database-saved address so the UI always shows this profile's wallet.
  const walletAddress = tonSessionMatchesProfile
    ? (tonRawAddress ? toUserFriendlyAddress(tonRawAddress, false) : null)
    : profile?.wallet_address
      ? toUserFriendlyAddress(profile.wallet_address, false)
      : null;

  const effectiveRawAddress = tonSessionMatchesProfile ? tonRawAddress : (profile?.wallet_address ?? null);

  // When wallet connects or changes, save the new raw address to database.
  // Uses a ref to track what we last saved so we never fire duplicate RPC calls
  // and we always update when the address actually changes (including switching wallets).
  useEffect(() => {
    if (!tonRawAddress || !profile) return;
    // A restored TonConnect session may belong to another Telegram account on this device.
    // A profile without a wallet must only save a session after the user explicitly connects.
    if (!profile.wallet_address && !connectRequested.current) return;
    if (profile.wallet_address && tonRawAddress !== profile.wallet_address && !connectRequested.current) return;

    if (profile.wallet_address === tonRawAddress) {
      lastSavedConnection.current = { profileId: profile.id, address: tonRawAddress };
      connectRequested.current = false;
      setWalletError(null);
      return;
    }

    if (
      lastSavedConnection.current?.profileId === profile.id
      && lastSavedConnection.current.address === tonRawAddress
    ) return;

    let cancelled = false;
    connectRequested.current = false;
    setWalletError(null);
    void connectWallet(profile.id, tonRawAddress, profile.tg_id).then(async (result) => {
      if (cancelled) return;
      if (result.error) {
        lastSavedConnection.current = null;
        tonConnectUI.disconnect();
        setWalletError(result.message || result.error);
        return;
      }
      lastSavedConnection.current = { profileId: profile.id, address: tonRawAddress };
      await refresh();
    });

    return () => {
      cancelled = true;
    };
  }, [tonRawAddress, profile, refresh, tonConnectUI]);

  // When the TonConnect wallet disconnects, reset the saved-connection tracker.
  // We do NOT call disconnectWallet on the server here — TonConnect can briefly
  // report disconnected while restoring a session after the user leaves and
  // returns to the bot, or when another TG account's session overwrites this
  // one. The server wallet_address is only cleared when the user explicitly
  // taps "Disconnect".
  useEffect(() => {
    if (tonConnected) return;
    lastSavedConnection.current = null;
  }, [tonConnected]);

  const connect = useCallback(() => {
    connectRequested.current = true;
    setWalletError(null);
    setConnecting(true);

    void (async () => {
      // Replace an active session only when one actually exists.
      if (tonConnected) {
        await tonConnectUI.disconnect();
      }
      await tonConnectUI.openModal();
    })()
      .catch(() => {
        connectRequested.current = false;
        setWalletError('Could not open wallet connection. Please try again.');
      })
      .finally(() => setConnecting(false));
  }, [tonConnectUI, tonConnected]);

  useEffect(() => {
    connectRequested.current = false;
    lastSavedConnection.current = null;
    setWalletError(null);
    // Do NOT disconnect the shared TonConnect session here. TonConnect keeps a
    // single wallet session per device, shared across every Telegram account on
    // this origin. Force-disconnecting it when a profile without a saved wallet
    // loads would silently destroy the wallet another account on this device is
    // still using. Each profile's saved wallet_address is the source of truth;
    // a live session that belongs to a different account simply shows a
    // "reconnect" prompt instead of disconnecting anyone.
  }, [profile?.id]);

  const clearWalletError = useCallback(() => setWalletError(null), []);

  const disconnect = useCallback(() => {
    // Only disconnect the TonConnect session if it belongs to this profile
    if (tonSessionMatchesProfile) {
      tonConnectUI.disconnect();
    }
    if (profile) {
      disconnectWallet(profile.id, profile.tg_id)
        .then((result) => {
          if (result.error) {
            setWalletError(result.error === 'Could not disconnect this wallet' ? result.error : 'Could not disconnect wallet');
          }
          void refresh();
        })
        .catch(() => {
          setWalletError('Could not disconnect wallet. Please try again.');
          void refresh();
        });
    }
  }, [tonConnectUI, tonSessionMatchesProfile, profile, refresh]);

  const sendTransaction = useCallback(async (tx: SendTransactionRequest) => {
    // If TonConnect isn't connected with this profile's wallet, we can't send
    if (!tonSessionMatchesProfile) {
      setWalletError('Please reconnect your wallet to send transactions');
      return null;
    }
    try {
      const result = await tonConnectUI.sendTransaction(tx);
      return result;
    } catch {
      return null;
    }
  }, [tonConnectUI, tonSessionMatchesProfile]);

  const value = useMemo<WalletContextValue>(() => ({
    connected,
    walletAddress,
    rawAddress: effectiveRawAddress,
    connecting,
    walletError,
    needsReconnect,
    clearWalletError,
    connect,
    disconnect,
    sendTransaction,
  }), [connected, walletAddress, effectiveRawAddress, connecting, walletError, needsReconnect, clearWalletError, connect, disconnect, sendTransaction]);

  return (
    <WalletContext.Provider value={value}>
      {children}
    </WalletContext.Provider>
  );
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const localConnector = useMemo(() => {
    if (!shouldUseLocalWalletsList()) return null;
    const connector = new TonConnect({
      manifestUrl: MANIFEST_URL,
      walletsListSource: LOCAL_WALLETS_LIST_URL,
      analytics: { mode: 'off' },
    });
    seedConnectorWalletsList(connector);
    return connector;
  }, []);

  if (localConnector) {
    return (
      <TonConnectUIProvider connector={localConnector} analytics={{ mode: 'off' }}>
        <WalletProviderInner>{children}</WalletProviderInner>
      </TonConnectUIProvider>
    );
  }

  return (
    <TonConnectUIProvider manifestUrl={MANIFEST_URL} analytics={{ mode: 'off' }}>
      <WalletProviderInner>{children}</WalletProviderInner>
    </TonConnectUIProvider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used within WalletProvider');
  return ctx;
}
