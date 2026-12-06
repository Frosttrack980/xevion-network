import { createContext, useContext, useCallback, useEffect, useState, useRef, useMemo } from 'react';
import { TonConnectUIProvider, useTonConnectUI, useTonAddress, useTonWallet } from '@tonconnect/ui-react';
import type { SendTransactionRequest } from '@tonconnect/ui-react';
import { TonConnect } from '@tonconnect/sdk';
import { useProfile } from '@/hooks/useProfile';
import { connectWallet, disconnectWallet, walletMutationProfilePatch } from '@/lib/api';
import { toUserFriendlyAddress } from '@/lib/format';
import { APP_CONFIG } from '@/lib/config';
import { isInsideTelegram } from '@/lib/telegram';
import {
  buildTonConnectActionsConfiguration,
  hasMatchingPendingWalletConnect,
  serializePendingWalletConnect,
  WALLET_CONNECT_PENDING_KEY,
} from '@/lib/walletHelpers';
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

const OFFICIAL_MANIFEST_URL =
  typeof window !== 'undefined'
    ? `${window.location.origin}/tonconnect-manifest.json`
    : 'https://xevion-network.pages.dev/tonconnect-manifest.json';
const MANIFEST_URL = APP_CONFIG.tonConnectManifestUrl || OFFICIAL_MANIFEST_URL;
const WALLETS_LIST_URL = 'https://config.ton.org/wallets-v2.json';
const STAGING_WALLETS_LIST_URL =
  'https://raw.githubusercontent.com/ton-connect/wallets-list-staging/refs/heads/main/wallets-v2.json';
const LOCAL_WALLETS_LIST_URL =
  typeof window !== 'undefined' ? `${window.location.origin}/wallets-v2.json` : '/wallets-v2.json';
const PRE_CONNECT_DISCONNECT_TIMEOUT_MS = 150;

type WalletsManagerLike = {
  walletsListDTOCache?: Promise<unknown> | null;
  walletsListDTOCacheCreationTimestamp?: number | null;
  fetchWalletsListFromSource?: () => Promise<unknown>;
};

function createBundledWalletsResponse(): Response {
  return new Response(JSON.stringify(bundledWalletsV2), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function seedWalletsManager(walletsManager: WalletsManagerLike | undefined): void {
  if (!walletsManager) return;
  walletsManager.walletsListDTOCache = Promise.resolve(bundledWalletsV2);
  walletsManager.walletsListDTOCacheCreationTimestamp = Date.now();
  walletsManager.fetchWalletsListFromSource = async () => bundledWalletsV2;
}

function seedConnectorWalletsList(connector: TonConnect): void {
  const walletsManager = (connector as unknown as {
    walletsList?: WalletsManagerLike;
  }).walletsList;
  seedWalletsManager(walletsManager);
}

function isWalletsListRequestUrl(url: string): boolean {
  const baseUrl = url.split('?')[0];
  return (
    baseUrl === WALLETS_LIST_URL
    || baseUrl === STAGING_WALLETS_LIST_URL
    || baseUrl === LOCAL_WALLETS_LIST_URL
  );
}

let fetchOverrideActive = false;
function ensureTonConnectWalletsFallback(): boolean {
  if (fetchOverrideActive) return true;
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return false;

  const originalFetch = window.fetch.bind(window);
  const wrappedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    if (isWalletsListRequestUrl(url)) {
      // Serve the bundled wallets registry immediately so slow or restricted
      // mobile networks never block opening the wallet picker or Keeper deep link.
      return createBundledWalletsResponse();
    }
    return originalFetch(input, init);
  };

  try {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!descriptor || ('writable' in descriptor && descriptor.writable)) {
      window.fetch = wrappedFetch;
      fetchOverrideActive = true;
    } else if (descriptor.configurable) {
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        enumerable: descriptor.enumerable ?? true,
        writable: true,
        value: wrappedFetch,
      });
      fetchOverrideActive = true;
    }
  } catch {
    fetchOverrideActive = false;
  }

  seedWalletsManager((TonConnect as unknown as { walletsList?: WalletsManagerLike }).walletsList);
  return fetchOverrideActive;
}
ensureTonConnectWalletsFallback();

function markPendingConnect(profileId: string | null | undefined): void {
  if (!profileId || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(WALLET_CONNECT_PENDING_KEY, serializePendingWalletConnect(profileId));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function clearPendingConnect(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(WALLET_CONNECT_PENDING_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function readPendingConnectForProfile(profileId: string | null | undefined): boolean {
  if (!profileId || typeof sessionStorage === 'undefined') return false;
  try {
    const raw = sessionStorage.getItem(WALLET_CONNECT_PENDING_KEY);
    return hasMatchingPendingWalletConnect(raw, profileId);
  } catch {
    return false;
  }
}

function WalletProviderInner({ children }: { children: React.ReactNode }) {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const rawAddress = useTonAddress(false);
  const { profile, refresh, updateProfile } = useProfile();
  const [connecting, setConnecting] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const lastSavedConnection = useRef<{ profileId: string; address: string } | null>(null);
  const connectRequested = useRef(false);
  const connectingRef = useRef(false);
  const walletMutationEpochRef = useRef(0);

  const tonConnected = !!wallet;
  const tonRawAddress = rawAddress || null;

  // Determine whether the live TonConnect session belongs to THIS profile.
  // TonConnect stores its session in localStorage, shared across all Telegram
  // accounts on the same device. When user B connects a wallet, it overwrites
  // user A's TonConnect session. When user A returns, TonConnect will report
  // user B's wallet (or no wallet). In that case we must NOT treat the
  // TonConnect session as this profile's wallet — the database is the source
  // of truth for whether this profile has a wallet connected.
  const tonSessionMatchesProfile =
    tonConnected &&
    !!profile?.wallet_address &&
    tonRawAddress === profile.wallet_address;

  // A profile is "connected" when it has a wallet saved in the database.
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

  useEffect(() => {
    return tonConnectUI.onModalStateChange((state) => {
      if (state.status === 'closed' && state.closeReason === 'action-cancelled') {
        connectRequested.current = false;
        clearPendingConnect();
        connectingRef.current = false;
        setConnecting(false);
      }
    });
  }, [tonConnectUI]);

  // When wallet connects or changes, save the new raw address to database.
  // Uses a ref to track what we last saved so we never fire duplicate RPC calls
  // and we always update when the address actually changes (including switching wallets).
  useEffect(() => {
    if (!tonRawAddress || !profile) return;
    const explicitlyRequested = connectRequested.current || readPendingConnectForProfile(profile.id);
    // A restored TonConnect session may belong to another Telegram account on this device.
    // A profile without a wallet must only save a session after the user explicitly connects.
    if (!profile.wallet_address && !explicitlyRequested) return;
    if (profile.wallet_address && tonRawAddress !== profile.wallet_address && !explicitlyRequested) return;

    if (profile.wallet_address === tonRawAddress) {
      lastSavedConnection.current = { profileId: profile.id, address: tonRawAddress };
      connectRequested.current = false;
      clearPendingConnect();
      setWalletError(null);
      return;
    }

    if (
      lastSavedConnection.current?.profileId === profile.id
      && lastSavedConnection.current.address === tonRawAddress
    ) return;

    let cancelled = false;
    const mutationEpoch = ++walletMutationEpochRef.current;
    connectRequested.current = false;
    clearPendingConnect();
    setWalletError(null);
    void connectWallet(profile.id, tonRawAddress, profile.tg_id).then((result) => {
      if (cancelled || mutationEpoch !== walletMutationEpochRef.current) return;
      if (result.error) {
        lastSavedConnection.current = null;
        void tonConnectUI.disconnect().catch(() => {});
        setWalletError(result.message || result.error);
        return;
      }
      lastSavedConnection.current = { profileId: profile.id, address: tonRawAddress };
      const patch = walletMutationProfilePatch(result, 'connect', tonRawAddress);
      updateProfile(Object.keys(patch).length > 0 ? patch : { wallet_address: tonRawAddress, last_mine_at: new Date().toISOString() });
      void refresh();
    });

    return () => {
      cancelled = true;
    };
  }, [tonRawAddress, profile, refresh, updateProfile, tonConnectUI]);

  // When the TonConnect wallet disconnects, reset the saved-connection tracker.
  useEffect(() => {
    if (tonConnected) return;
    lastSavedConnection.current = null;
  }, [tonConnected]);

  const connect = useCallback(() => {
    if (connectingRef.current) return;
    connectingRef.current = true;
    connectRequested.current = true;
    markPendingConnect(profile?.id);
    setWalletError(null);
    setConnecting(true);

    void (async () => {
      // Clear any previous session without blocking modal open for the SDK's
      // 12-second bridge disconnect timeout on slow mobile connections.
      if (tonConnected || tonConnectUI.connected) {
        await Promise.race([
          tonConnectUI.disconnect().catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, PRE_CONNECT_DISCONNECT_TIMEOUT_MS)),
        ]);
      }
      await tonConnectUI.openModal();
    })()
      .catch(() => {
        connectRequested.current = false;
        clearPendingConnect();
        setWalletError('Could not open wallet connection. Please try again.');
      })
      .finally(() => {
        connectingRef.current = false;
        setConnecting(false);
      });
  }, [profile?.id, tonConnectUI, tonConnected]);

  useEffect(() => {
    connectRequested.current = false;
    lastSavedConnection.current = null;
    setWalletError(null);
  }, [profile?.id]);

  const clearWalletError = useCallback(() => setWalletError(null), []);

  const disconnect = useCallback(() => {
    const mutationEpoch = ++walletMutationEpochRef.current;
    connectRequested.current = false;
    lastSavedConnection.current = null;
    clearPendingConnect();
    setWalletError(null);

    // Only disconnect the TonConnect session if it belongs to this profile
    if (tonSessionMatchesProfile) {
      void tonConnectUI.disconnect().catch(() => {});
    }
    if (profile) {
      disconnectWallet(profile.id, profile.tg_id)
        .then((result) => {
          if (mutationEpoch !== walletMutationEpochRef.current) return;
          if (result.error) {
            setWalletError(result.error === 'Could not disconnect this wallet' ? result.error : 'Could not disconnect wallet');
          } else {
            const patch = walletMutationProfilePatch(result, 'disconnect');
            updateProfile(Object.keys(patch).length > 0 ? patch : { wallet_address: null, last_mine_at: null });
          }
          void refresh();
        })
        .catch(() => {
          if (mutationEpoch !== walletMutationEpochRef.current) return;
          setWalletError('Could not disconnect wallet. Please try again.');
          void refresh();
        });
    }
  }, [tonConnectUI, tonSessionMatchesProfile, profile, refresh, updateProfile]);

  const sendTransaction = useCallback(async (tx: SendTransactionRequest) => {
    // If TonConnect isn't connected with this profile's wallet, we can't send
    if (!tonSessionMatchesProfile) {
      setWalletError('Please reconnect your wallet to send transactions');
      return null;
    }
    setWalletError(null);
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
  const actionsConfiguration = useMemo(() => (
    buildTonConnectActionsConfiguration({
      telegramBotUsername: APP_CONFIG.telegramBotUsername,
      inTelegram: isInsideTelegram(),
    })
  ), []);

  const fallbackConnector = useMemo(() => {
    if (ensureTonConnectWalletsFallback()) return null;
    const connector = new TonConnect({
      manifestUrl: MANIFEST_URL,
      walletsListSource: LOCAL_WALLETS_LIST_URL,
      analytics: { mode: 'off' },
    });
    seedConnectorWalletsList(connector);
    return connector;
  }, []);

  if (fallbackConnector) {
    return (
      <TonConnectUIProvider
        connector={fallbackConnector}
        actionsConfiguration={actionsConfiguration}
        analytics={{ mode: 'off' }}
      >
        <WalletProviderInner>{children}</WalletProviderInner>
      </TonConnectUIProvider>
    );
  }

  return (
    <TonConnectUIProvider
      manifestUrl={MANIFEST_URL}
      actionsConfiguration={actionsConfiguration}
      analytics={{ mode: 'off' }}
    >
      <WalletProviderInner>{children}</WalletProviderInner>
    </TonConnectUIProvider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used within WalletProvider');
  return ctx;
}
