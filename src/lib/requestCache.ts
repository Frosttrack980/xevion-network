export function createAsyncCoalescer<V>(
  ttlMs: number,
  maxEntries = 100,
  nowFn: () => number = () => Date.now(),
) {
  const cache = new Map<string, { value: V; expiresAt: number }>();
  const inFlight = new Map<string, Promise<V>>();

  const prune = (now: number) => {
    for (const [key, entry] of cache.entries()) {
      if (now >= entry.expiresAt) cache.delete(key);
    }
    while (cache.size > maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  };

  return {
    async run(
      key: string,
      loader: () => Promise<V>,
      options: { bypassCache?: boolean; shouldCache?: (value: V) => boolean } = {},
    ): Promise<V> {
      const now = nowFn();
      if (!options.bypassCache) {
        const cached = cache.get(key);
        if (cached && now < cached.expiresAt) {
          return cached.value;
        }
      }

      const existing = inFlight.get(key);
      if (existing) {
        return existing;
      }

      const promise = (async () => {
        const value = await loader();
        const shouldCache = options.shouldCache ? options.shouldCache(value) : true;
        if (shouldCache && ttlMs > 0) {
          const completedAt = nowFn();
          cache.set(key, { value, expiresAt: completedAt + ttlMs });
          if (cache.size > maxEntries) prune(completedAt);
        }
        return value;
      })().finally(() => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }
      });

      inFlight.set(key, promise);
      return promise;
    },

    invalidate(key?: string) {
      if (key === undefined) {
        cache.clear();
      } else {
        cache.delete(key);
      }
    },

    invalidatePrefix(prefix: string) {
      for (const key of cache.keys()) {
        if (key.startsWith(prefix)) {
          cache.delete(key);
        }
      }
    },
  };
}

export async function promiseWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage = 'Request timed out',
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function createTrailingCooldown(cooldownMs: number, nowFn: () => number = () => Date.now()) {
  let lastRunAt = 0;
  let inFlight: Promise<unknown> | null = null;

  return {
    async run<T>(task: () => Promise<T>, fallbackValue: T, force = false): Promise<T> {
      if (inFlight) {
        return inFlight as Promise<T>;
      }
      const now = nowFn();
      if (!force && lastRunAt > 0 && now - lastRunAt < cooldownMs) {
        return fallbackValue;
      }
      const pending = (async () => {
        lastRunAt = nowFn();
        return await task();
      })().finally(() => {
        if (inFlight === pending) {
          inFlight = null;
        }
      });
      inFlight = pending;
      return pending;
    },
    reset() {
      lastRunAt = 0;
    },
  };
}
