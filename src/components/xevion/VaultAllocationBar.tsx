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
  const combinedUnits = safeAvx + safeTon * 10;
  const avxShare = combinedUnits > 0 ? Math.min(92, Math.max(8, Math.round((safeAvx / combinedUnits) * 100))) : 50;
  const tonShare = 100 - avxShare;

  return (
    <div className="py-4 border-y xvn-hairline-border">
      <div className="flex items-center justify-between gap-3 text-[11px] font-mono mb-2">
        <span className="text-aurevix-sky tabular-nums">AVX {avxShare}%</span>
        <span className="text-gray-400 tabular-nums">TON {tonShare}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-navy-100 flex">
        <div
          className="h-full bg-gradient-to-r from-aurevix-electric to-aurevix-sky transition-all duration-500"
          style={{ width: `${avxShare}%` }}
        />
        <div
          className="h-full bg-sky-400/60 transition-all duration-500"
          style={{ width: `${tonShare}%` }}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 tabular-nums">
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
