import { useEffect, useState, useCallback } from 'react';
import { Users, Loader2, AlertTriangle, RefreshCw, CheckCircle2, XCircle, Wallet, ChevronRight } from 'lucide-react';
import { fetchAdminUserReferrals, type AdminUserReferral, type AdminUserReferralHistory as ReferralHistory } from '@/lib/adminApi';
import { formatDateTime } from '@/lib/format';

function referralName(referral: AdminUserReferral) {
  if (referral.username) return `@${referral.username}`;
  return referral.first_name || 'No username';
}

function SummaryTile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] p-3 text-center min-w-0">
      <p className={`numeric-display text-lg font-bold ${tone}`}>{value}</p>
      <p className="text-[10px] text-gray-500 mt-1">{label}</p>
    </div>
  );
}

export function AdminReferralHistory({ profileId, onReferralOpen }: { profileId: string; onReferralOpen: (referredProfileId: string) => void }) {
  const [history, setHistory] = useState<ReferralHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchAdminUserReferrals(profileId);
    if (result.error || !result.data) {
      setError(result.error ?? 'Could not load referral history');
      setHistory(null);
    } else {
      setHistory(result.data);
    }
    setLoading(false);
  }, [profileId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="rounded-2xl xvn-surface-panel p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Users size={16} className="text-xvn-volt" />
          <h4 className="text-sm font-semibold text-white">Referral History</h4>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-[var(--xvn-surface-inset)] disabled:opacity-50"
          title="Refresh referral history"
          aria-label="Refresh referral history"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {loading && !history && (
        <div className="flex items-center justify-center gap-2 py-6 text-xs text-gray-500">
          <Loader2 size={14} className="animate-spin" /> Loading referrals...
        </div>
      )}

      {error && !loading && (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <AlertTriangle size={18} className="text-red-400" />
          <p className="text-xs text-red-400">{error}</p>
          <button type="button" onClick={() => void load()} className="text-xs text-xvn-volt hover:underline">Try again</button>
        </div>
      )}

      {history && (
        <>
          {history.walletConnectionRequired && (
            <p className="mb-2.5 text-[11px] text-amber-300/90">
              Wallet Connection Requirement is ON — showing only referrals who have connected a wallet for the first time.
            </p>
          )}
          <div className="grid grid-cols-3 gap-2 mb-3">
            <SummaryTile label="Total Referrals" value={history.summary.total} tone="text-white" />
            <SummaryTile label="Active" value={history.summary.active} tone="text-emerald-400" />
            <SummaryTile label="Inactive" value={history.summary.inactive} tone="text-gray-400" />
          </div>

          {history.referrals.length === 0 ? (
            <p className="text-xs text-gray-600 py-3 text-center">No referrals yet</p>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              {history.referrals.map((referral) => (
                <button
                  type="button"
                  key={referral.id}
                  onClick={() => onReferralOpen(referral.referred_id)}
                  className="w-full text-left rounded-lg border xvn-hairline-border bg-[var(--xvn-surface-inset)] hover:border-xvn-teal/40 transition-colors px-3 py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white truncate">{referralName(referral)}</p>
                    <p className="text-[10px] text-gray-500 font-mono">TG ID {referral.tg_id ?? '—'}</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">Joined {formatDateTime(referral.joined_at)}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className={`inline-flex items-center gap-1 text-[10px] ${referral.wallet_connected ? 'text-emerald-400' : 'text-gray-500'}`}>
                        <Wallet size={10} /> {referral.wallet_connected ? 'Wallet connected' : 'No wallet'}
                      </span>
                      <span className={`inline-flex items-center gap-1 text-[10px] ${referral.has_confirmed_deposit ? 'text-emerald-400' : 'text-gray-500'}`}>
                        {referral.has_confirmed_deposit ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                        {referral.has_confirmed_deposit ? 'Deposited' : 'No deposit'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-shrink-0 flex-col items-end gap-1.5">
                    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${referral.active ? 'text-emerald-400' : 'text-gray-400'}`}>
                      {referral.active ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                      {referral.active ? 'Active' : 'Inactive'}
                    </span>
                    <ChevronRight size={14} className="text-gray-500" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
