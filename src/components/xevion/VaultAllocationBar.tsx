import { formatBalance } from '@/lib/format';
import { AvxMark, TonMark } from '@/components/xevion/AssetMark';

interface VaultAllocationBarProps {
  avxBalance: number;
  tonBalance: number;
  totalEarned: number | null;
  totalWithdrawn: number | null;
  earnedLabel: string;
  withdrawnLabel: string;
}

export function VaultAllocationBar({
  avxBalance,
  tonBalance,
  totalEarned,
  totalWithdrawn,
  earnedLabel,
  withdrawnLabel,
}: VaultAllocationBarProps) {
  const safeAvx = Math.max(0, Number(avxBalance) || 0);
  const safeTon = Math.max(0, Number(tonBalance) || 0);

  return (
    <div className="xvn-desk-panel rounded-xl overflow-hidden xvn-stagger-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x xvn-divide-hairline">
        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AvxMark size={18} />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-xvn-volt">AVX</span>
          </div>
          <span className="font-mono text-sm font-bold text-white tabular-nums truncate">
            {formatBalance(safeAvx)} AVX
          </span>
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <TonMark size={18} />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-sky-400">TON</span>
          </div>
          <span className="font-mono text-sm font-bold text-white tabular-nums truncate">
            {formatBalance(safeTon)} TON
          </span>
        </div>
      </div>

      {/* Subtle kinetic energy flow hairline */}
      <div className="h-[2px] w-full bg-[var(--xvn-surface-inset)] relative overflow-hidden">
        <div className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-xvn-teal/65 to-transparent animate-loading-sweep" />
      </div>

      <div className="px-4 py-2.5 bg-[var(--xvn-surface-subtle)] border-t xvn-hairline-border flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 tabular-nums">
        <span>
          {earnedLabel}:{' '}
          <strong className="text-emerald-400 font-mono">
            {totalEarned === null ? '…' : `${formatBalance(totalEarned)} AVX`}
          </strong>
        </span>
        <span>
          {withdrawnLabel}:{' '}
          <strong className="text-white font-mono">
            {totalWithdrawn === null ? '…' : `${formatBalance(totalWithdrawn)} TON`}
          </strong>
        </span>
      </div>
    </div>
  );
}
