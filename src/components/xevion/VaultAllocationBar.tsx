import { formatBalance } from '@/lib/format';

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
    <div className="py-4 border-y xvn-hairline-border space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-xvn-teal shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-xvn-volt">AVX</span>
          </div>
          <span className="font-mono text-xs font-bold text-white tabular-nums truncate">
            {formatBalance(safeAvx)} AVX
          </span>
        </div>

        <div className="rounded-2xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-sky-400 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-sky-400">TON</span>
          </div>
          <span className="font-mono text-xs font-bold text-white tabular-nums truncate">
            {formatBalance(safeTon)} TON
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 tabular-nums">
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
