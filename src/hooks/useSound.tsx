import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from 'react';

const SOUND_KEY = 'aurevix_sound';

type SoundType = 'tap' | 'success' | 'error' | 'reward' | 'spin' | 'coin' | 'notification';

type SoundContextValue = {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  play: (type: SoundType) => void;
  startSpin: () => void;
  stopSpin: () => void;
};

const SoundContext = createContext<SoundContextValue | null>(null);

type WaveType = OscillatorType;

function playTone(
  ctx: AudioContext,
  master: GainNode,
  freq: number,
  startOffset: number,
  duration: number,
  type: WaveType = 'sine',
  gain: number = 0.25,
) {
  // Schedule relative to currentTime. When the context is suspended,
  // currentTime is frozen — but since we call resume() synchronously
  // just before this (in the same user-gesture call stack), the context
  // will start running and the clock will reach our scheduled time.
  const t0 = ctx.currentTime + startOffset + 0.05;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(env);
  env.connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

function playTap(ctx: AudioContext, master: GainNode) {
  playTone(ctx, master, 880, 0, 0.06, 'square', 0.15);
}

function playSuccess(ctx: AudioContext, master: GainNode) {
  playTone(ctx, master, 523.25, 0, 0.12, 'sine', 0.22);
  playTone(ctx, master, 659.25, 0.08, 0.12, 'sine', 0.22);
  playTone(ctx, master, 783.99, 0.16, 0.16, 'sine', 0.22);
}

function playError(ctx: AudioContext, master: GainNode) {
  playTone(ctx, master, 220, 0, 0.14, 'sawtooth', 0.18);
  playTone(ctx, master, 165, 0.1, 0.16, 'sawtooth', 0.18);
}

function playReward(ctx: AudioContext, master: GainNode) {
  playTone(ctx, master, 523.25, 0, 0.1, 'sine', 0.25);
  playTone(ctx, master, 659.25, 0.08, 0.1, 'sine', 0.25);
  playTone(ctx, master, 783.99, 0.16, 0.1, 'sine', 0.25);
  playTone(ctx, master, 1046.5, 0.24, 0.2, 'sine', 0.25);
  playTone(ctx, master, 1318.5, 0.32, 0.28, 'triangle', 0.18);
}

function playCoin(ctx: AudioContext, master: GainNode) {
  playTone(ctx, master, 988, 0, 0.07, 'square', 0.15);
  playTone(ctx, master, 1319, 0.05, 0.09, 'square', 0.15);
}

function playNotification(ctx: AudioContext, master: GainNode) {
  playTone(ctx, master, 660, 0, 0.09, 'sine', 0.18);
  playTone(ctx, master, 880, 0.07, 0.12, 'sine', 0.18);
}

export function SoundProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(() => {
    const saved = localStorage.getItem(SOUND_KEY);
    return saved === null ? true : saved === 'true';
  });

  const enabledRef = useRef(enabled);
  useEffect(() => { enabledRef.current = enabled; }, [enabled]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const lastPlayedRef = useRef<Record<string, number>>({});

  // Create AudioContext lazily. Must be called from within a user gesture
  // (e.g. click handler) so the browser allows resume().
  const getCtx = useCallback((): AudioContext | null => {
    if (!audioCtxRef.current) {
      try {
        const Ctor = window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value = 0.8;
        master.connect(ctx.destination);
        audioCtxRef.current = ctx;
        masterGainRef.current = master;
      } catch {
        return null;
      }
    }
    return audioCtxRef.current;
  }, []);

  // Unlock audio on first user gesture. This runs synchronously in the
  // gesture handler — we create the context and call resume() without
  // awaiting, which satisfies mobile WebView autoplay policies.
  useEffect(() => {
    const unlock = () => {
      const ctx = getCtx();
      if (!ctx) return;
      // Fire-and-forget resume. The key is that this runs synchronously
      // inside the user gesture, not in a Promise continuation.
      if (ctx.state !== 'running') {
        ctx.resume().catch(() => {});
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock);

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [getCtx]);

  const setEnabled = useCallback((v: boolean) => {
    setEnabledState(v);
    localStorage.setItem(SOUND_KEY, String(v));
  }, []);

  const play = useCallback((type: SoundType) => {
    if (!enabledRef.current) return;

    const now = Date.now();
    const minInterval: Record<SoundType, number> = {
      tap: 80, success: 200, error: 200, reward: 300,
      spin: 100, coin: 200, notification: 300,
    };
    const last = lastPlayedRef.current[type] ?? 0;
    if (now - last < minInterval[type]) return;
    lastPlayedRef.current[type] = now;

    // Get/create context synchronously — must be in user gesture call stack
    const ctx = getCtx();
    if (!ctx) return;
    const master = masterGainRef.current;
    if (!master) return;

    // Resume if needed — fire and forget, DO NOT await.
    // Calling resume() synchronously within the user gesture is what
    // unlocks audio on mobile. Awaiting it would move us outside the
    // gesture call stack and the unlock would fail.
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }

    // Schedule oscillators immediately. When ctx is suspended,
    // currentTime is frozen (e.g. at 0). We schedule at currentTime+0.05.
    // Once resume() takes effect (within the same gesture), the clock
    // starts ticking and reaches our scheduled time in ~50ms.
    try {
      switch (type) {
        case 'tap':          playTap(ctx, master); break;
        case 'success':      playSuccess(ctx, master); break;
        case 'error':        playError(ctx, master); break;
        case 'reward':       playReward(ctx, master); break;
        case 'coin':         playCoin(ctx, master); break;
        case 'notification': playNotification(ctx, master); break;
        case 'spin':         break;
      }
    } catch {
      // Audio not available
    }
  }, [getCtx]);

  const startSpin = useCallback(() => {
    if (!enabledRef.current) return;
    const ctx = getCtx();
    const master = masterGainRef.current;
    if (!ctx || !master) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});

    try {
      const spinCtx = ctx as AudioContext & { _spinNodes?: AudioScheduledSourceNode[]; _spinGain?: GainNode };
      const previousNodes = spinCtx._spinNodes ?? [];
      previousNodes.forEach((node) => {
        try { node.stop(); node.disconnect(); } catch { return; }
      });
      spinCtx._spinGain?.disconnect();

      const t = ctx.currentTime + 0.03;
      const spinGain = ctx.createGain();
      spinGain.gain.setValueAtTime(0.0001, t);
      spinGain.gain.exponentialRampToValueAtTime(0.16, t + 0.18);
      spinGain.gain.exponentialRampToValueAtTime(0.0001, t + 3.95);
      spinGain.connect(master);

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(110, t);
      body.frequency.exponentialRampToValueAtTime(460, t + 3.7);
      body.connect(spinGain);
      body.start(t);
      body.stop(t + 4);

      const shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(220, t);
      shimmer.frequency.exponentialRampToValueAtTime(920, t + 3.7);
      const shimmerGain = ctx.createGain();
      shimmerGain.gain.value = 0.18;
      shimmer.connect(shimmerGain);
      shimmerGain.connect(spinGain);
      shimmer.start(t);
      shimmer.stop(t + 4);

      const tickNodes: AudioScheduledSourceNode[] = [body, shimmer];
      for (let i = 0; i < 28; i += 1) {
        const progress = i / 28;
        const tickTime = t + 0.12 + progress * 3.55;
        const tick = ctx.createOscillator();
        const tickGain = ctx.createGain();
        tick.type = 'square';
        tick.frequency.setValueAtTime(680 + progress * 420, tickTime);
        tickGain.gain.setValueAtTime(0.07 - progress * 0.025, tickTime);
        tickGain.gain.exponentialRampToValueAtTime(0.0001, tickTime + 0.035);
        tick.connect(tickGain);
        tickGain.connect(spinGain);
        tick.start(tickTime);
        tick.stop(tickTime + 0.04);
        tickNodes.push(tick);
      }

      spinCtx._spinNodes = tickNodes;
      spinCtx._spinGain = spinGain;
    } catch {
      // Audio not available
    }
  }, [getCtx]);

  const stopSpin = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const spinCtx = ctx as AudioContext & { _spinNodes?: AudioScheduledSourceNode[]; _spinGain?: GainNode };
    const now = ctx.currentTime;
    if (spinCtx._spinGain) {
      spinCtx._spinGain.gain.cancelScheduledValues(now);
      spinCtx._spinGain.gain.setValueAtTime(Math.max(spinCtx._spinGain.gain.value, 0.0001), now);
      spinCtx._spinGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    }
    (spinCtx._spinNodes ?? []).forEach((node) => {
      try { node.stop(now + 0.14); } catch { return; }
    });
    spinCtx._spinNodes = undefined;
    spinCtx._spinGain = undefined;
  }, []);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      masterGainRef.current = null;
    };
  }, []);

  return (
    <SoundContext.Provider value={{ enabled, setEnabled, play, startSpin, stopSpin }}>
      {children}
    </SoundContext.Provider>
  );
}

export function useSound() {
  const ctx = useContext(SoundContext);
  if (!ctx) throw new Error('useSound must be used within SoundProvider');
  return ctx;
}
