import { useState, useRef, useEffect } from 'react';
import { Dices, Info, ShieldCheck, CheckCircle2, XCircle, ChevronDown } from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useSound } from '@/hooks/useSound';
import { useLanguage } from '@/hooks/useLanguage';
import { getXevionCopy } from '@/lib/xevionCopy';

type DiceTarget = 'low' | 'high' | 1 | 2 | 3 | 4 | 5 | 6;

interface RollEntry {
  id: number;
  face: number;
  target: DiceTarget;
  hit: boolean;
  timestamp: string;
}

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[30, 30], [70, 70]],
  3: [[30, 30], [50, 50], [70, 70]],
  4: [[30, 30], [70, 30], [30, 70], [70, 70]],
  5: [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]],
  6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]],
};

function matchesTarget(face: number, target: DiceTarget): boolean {
  if (target === 'low') return face >= 1 && face <= 3;
  if (target === 'high') return face >= 4 && face <= 6;
  return face === target;
}

function formatTargetLabel(target: DiceTarget, copy: ReturnType<typeof getXevionCopy>): string {
  if (target === 'low') return copy.dice_low;
  if (target === 'high') return copy.dice_high;
  return `${copy.dice_exact} #${target}`;
}

export function XevionDiceCard() {
  const { lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [target, setTarget] = useState<DiceTarget>('high');
  const [face, setFace] = useState<number>(6);
  const [rolling, setRolling] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<{ face: number; hit: boolean } | null>(null);
  const [history, setHistory] = useState<RollEntry[]>([]);
  const [showRules, setShowRules] = useState(false);
  const timerRef = useRef<number | null>(null);
  const cycleRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (cycleRef.current) window.clearInterval(cycleRef.current);
    };
  }, []);

  const probabilityPercent = target === 'low' || target === 'high' ? 50 : 16.7;
  const probability = `${probabilityPercent.toFixed(1)}%`;

  const handleRoll = () => {
    if (rolling) return;
    haptic('medium');
    play('tap');
    setRolling(true);
    setLastOutcome(null);

    cycleRef.current = window.setInterval(() => {
      setFace(Math.floor(Math.random() * 6) + 1);
    }, 80);

    timerRef.current = window.setTimeout(() => {
      if (cycleRef.current) {
        window.clearInterval(cycleRef.current);
        cycleRef.current = null;
      }
      const finalFace = Math.floor(Math.random() * 6) + 1;
      const hit = matchesTarget(finalFace, target);
      setFace(finalFace);
      setRolling(false);
      setLastOutcome({ face: finalFace, hit });
      if (hit) {
        haptic('success');
        play('reward');
      } else {
        haptic('light');
      }
      setHistory((prev) => [
        {
          id: Date.now(),
          face: finalFace,
          target,
          hit,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        },
        ...prev.slice(0, 4),
      ]);
      timerRef.current = null;
    }, 680);
  };

  return (
    <div className="space-y-6">
      {/* Open Arena Stage */}
      <section className="xvn-stage-spotlight rounded-3xl px-4 py-6 sm:px-6 border xvn-hairline-border relative overflow-hidden">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-aurevix-sky mb-1">
              <Dices size={14} className="shrink-0" />
              <span>{copy.dice_preview_badge}</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold text-white">{copy.dice_title}</h2>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] text-gray-500">{copy.dice_win_chance}</p>
            <p className="font-mono text-base font-bold text-aurevix-sky tabular-nums">{probability}</p>
          </div>
        </div>

        {/* Truthful Preview Notice (Inline Hairline Callout) */}
        <div className="flex items-start gap-2.5 py-3 border-y xvn-hairline-border mb-5">
          <Info size={15} className="text-aurevix-sky shrink-0 mt-0.5" />
          <p className="text-[11px] text-aurevix-silver/80 leading-relaxed">{copy.dice_preview_notice}</p>
        </div>

        {/* Perspective 3D-feel Cube Stage + Probability Track */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center mb-6">
          <div className="md:col-span-5 flex flex-col items-center justify-center py-2">
            <div className="relative flex items-center justify-center">
              <div
                className={`absolute -inset-4 rounded-full blur-2xl transition-colors duration-300 ${
                  lastOutcome?.hit
                    ? 'bg-emerald-400/25'
                    : rolling
                    ? 'bg-aurevix-electric/25'
                    : 'bg-aurevix-electric/10'
                }`}
              />
              <div
                className={`relative w-28 h-28 rounded-3xl mining-core-orb flex items-center justify-center shadow-aurevix-lg transition-transform duration-300 ${
                  rolling ? 'xvn-dice-tumble' : 'scale-100'
                }`}
              >
                <svg viewBox="0 0 100 100" className="w-20 h-20" aria-label={`Die showing ${face}`}>
                  <rect
                    x="8"
                    y="8"
                    width="84"
                    height="84"
                    rx="18"
                    fill="none"
                    stroke={lastOutcome?.hit ? '#34D399' : '#14B8A6'}
                    strokeWidth="2.4"
                    strokeOpacity="0.72"
                  />
                  {PIP_POSITIONS[face]?.map(([cx, cy], idx) => (
                    <circle
                      key={idx}
                      cx={cx}
                      cy={cy}
                      r="7.5"
                      fill={lastOutcome?.hit ? '#34D399' : '#2DD4BF'}
                    />
                  ))}
                </svg>
              </div>
            </div>

            <div className="h-7 mt-3 flex items-center justify-center">
              {lastOutcome && (
                <div className="flex items-center gap-2 text-xs font-semibold animate-slide-up">
                  {lastOutcome.hit ? (
                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle size={15} className="text-gray-400 shrink-0" />
                  )}
                  <span className={lastOutcome.hit ? 'text-emerald-400' : 'text-gray-300'}>
                    {copy.dice_last_roll}: #{lastOutcome.face} · {lastOutcome.hit ? copy.dice_hit : copy.dice_miss}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="md:col-span-7 space-y-4">
            {/* Hit Probability Meter */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="text-gray-400">{copy.dice_win_chance}</span>
                <span className="font-mono font-semibold text-aurevix-sky tabular-nums">{probability}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-navy-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-aurevix-electric to-aurevix-sky transition-all duration-300"
                  style={{ width: `${probabilityPercent}%` }}
                />
              </div>
            </div>

            {/* Target Outcome Selector */}
            <div>
              <p className="text-xs font-medium text-gray-400 mb-2">{copy.dice_choose_target}</p>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => { haptic('light'); play('tap'); setTarget('low'); }}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold border transition-all btn-press ${
                    target === 'low'
                      ? 'bg-aurevix-electric/20 border-aurevix-electric/55 text-aurevix-sky'
                      : 'border-aurevix-silver/15 text-gray-400 hover:text-gray-200'
                  }`}
                >
                  {copy.dice_low} · 50%
                </button>
                <button
                  type="button"
                  onClick={() => { haptic('light'); play('tap'); setTarget('high'); }}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold border transition-all btn-press ${
                    target === 'high'
                      ? 'bg-aurevix-electric/20 border-aurevix-electric/55 text-aurevix-sky'
                      : 'border-aurevix-silver/15 text-gray-400 hover:text-gray-200'
                  }`}
                >
                  {copy.dice_high} · 50%
                </button>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {([1, 2, 3, 4, 5, 6] as const).map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => { haptic('light'); play('tap'); setTarget(num); }}
                    className={`min-h-[44px] rounded-xl font-mono text-sm font-bold border transition-all btn-press tabular-nums ${
                      target === num
                        ? 'bg-aurevix-electric/20 border-aurevix-electric/55 text-aurevix-sky'
                        : 'border-aurevix-silver/15 text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleRoll}
              disabled={rolling}
              className="w-full min-h-[48px] rounded-2xl btn-aurevix-primary font-bold text-sm btn-press flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Dices size={18} className={rolling ? 'animate-spin' : ''} />
              <span>{rolling ? copy.dice_rolling : copy.dice_roll_btn}</span>
            </button>
          </div>
        </div>

        {/* Transparent Rules Accordion */}
        <div className="pt-3 border-t xvn-hairline-border">
          <button
            type="button"
            onClick={() => { haptic('light'); setShowRules((v) => !v); }}
            className="w-full min-h-[40px] flex items-center justify-between gap-2 text-xs font-medium text-gray-400 hover:text-gray-200"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-aurevix-sky shrink-0" />
              {copy.dice_rules_title}
            </span>
            <ChevronDown size={15} className={`transition-transform ${showRules ? 'rotate-180 text-aurevix-sky' : ''}`} />
          </button>
          {showRules && (
            <p className="mt-2 text-xs text-gray-400 leading-relaxed animate-slide-up">
              {copy.dice_rules_desc}
            </p>
          )}
        </div>
      </section>

      {/* Hairline Session Log */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400">{copy.dice_recent_rolls}</h3>
          <span className="text-[11px] text-gray-500 font-mono tabular-nums">{history.length}/5</span>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-gray-500 py-3 border-t xvn-hairline-border">{copy.dice_no_rolls}</p>
        ) : (
          <div className="xvn-divide-hairline border-y xvn-hairline-border">
            {history.map((entry) => (
              <div key={entry.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono font-bold text-white tabular-nums">#{entry.face}</span>
                  <span className="text-gray-400 truncate">{formatTargetLabel(entry.target, copy)}</span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className={`font-semibold ${entry.hit ? 'text-emerald-400' : 'text-gray-500'}`}>
                    {entry.hit ? copy.dice_hit : copy.dice_miss}
                  </span>
                  <span className="text-[10px] text-gray-600 font-mono tabular-nums">{entry.timestamp}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
