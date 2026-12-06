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
    <div className="xvn-desk-panel rounded-xl p-4 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="xvn-desk-inset rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AvxMark size={16} />
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-xvn-volt">AVX</span>
          </div>
          <span className="font-mono text-xs font-bold text-white tabular-nums truncate">
            {formatBalance(safeAvx)} AVX
          </span>
        </div>

        <div className="xvn-desk-inset rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <TonMark size={16} />
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-sky-400">TON</span>
          </div>
          <span className="font-mono text-xs font-bold text-white tabular-nums truncate">
            {formatBalance(safeTon)} TON
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t xvn-hairline-border text-[11px] text-gray-400 tabular-nums">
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
