export type ImageResult = {
  /**
   * The file URI to the rendered image.
   */
  uri: string;
  /**
   * Image width in dp.
   */
  width: number;
  /**
   * Image height in dp.
   */
  height: number;
  /**
   * Scale factor of the image. Multiply the dp dimensions by this value to get the dimensions in pixels.
   */
  scale: number;
};

/**
 * Logical format identifier for the persisted icon cache file.
 */
export const ICON_CACHE_KIND = 'react-native-vector-icons/icon-source-cache';

/**
 * Current on-disk shape version. Bump when the envelope changes and add a
 * migrator in {@link normalizeIconCachePayload}.
 */
export const ICON_CACHE_FORMAT_VERSION = 2;

/**
 * A single cached icon render result plus bookkeeping.
 */
export type IconCacheEntry<V = ImageResult> = {
  value: V;
  /** Epoch milliseconds when the entry was written by this cache. */
  savedAt: number;
  /** Shape version of the entry value, for future migrations. */
  shapeVersion?: number;
};

/**
 * Versioned, atomically writable cache envelope.
 */
export type IconCacheEnvelope<V = ImageResult> = {
  kind: typeof ICON_CACHE_KIND;
  version: number;
  entries: Record<string, IconCacheEntry<V> | V>;
};

/**
 * Storage backend for the serialized cache. Tests and hosts inject an
 * implementation (in-memory map, file with atomic rename, AsyncStorage, ...).
 *
 * Implementations are responsible for atomicity of {@link write}: a process
 * killed mid-write must leave either the previous payload or the new one, never
 * a half-written file that readers mistake for a complete cache.
 */
export interface IconCacheStorage {
  read(): string | null | undefined | Promise<string | null | undefined>;
  write(serialized: string): void | Promise<void>;
}

/**
 * Synchronous in-memory storage used by default and by tests that do not need
 * persistence across cache instances.
 */
export function createMemoryIconCacheStorage(
  initial?: string,
): IconCacheStorage & { getRaw(): string | null; setRaw(value: string | null): void } {
  let raw: string | null = initial ?? null;
  return {
    read: () => raw,
    write: (serialized) => {
      raw = serialized;
    },
    getRaw: () => raw,
    setRaw: (value) => {
      raw = value;
    },
  };
}

/**
 * Minimal key/value store shape compatible with AsyncStorage-like backends
 * (`getItem`/`setItem`) and browser `localStorage` wrappers. The whole cache
 * envelope is kept under one key.
 */
export interface IconCacheKeyValueStore {
  getItem(key: string): string | null | undefined | Promise<string | null | undefined>;
  setItem(key: string, value: string): void | Promise<void>;
}

export const DEFAULT_ICON_CACHE_STORE_KEY = 'rnvi.icon-source-cache.v2';

/**
 * Adapt an AsyncStorage-compatible key/value store to {@link IconCacheStorage}.
 */
export function createKeyValueIconCacheStorage(
  store: IconCacheKeyValueStore,
  storeKey: string = DEFAULT_ICON_CACHE_STORE_KEY,
): IconCacheStorage {
  return {
    read: () => store.getItem(storeKey),
    write: (serialized) => store.setItem(storeKey, serialized),
  };
}

export type IconCacheLoadStats = {
  /** Entries accepted into memory after loading. */
  loaded: number;
  /** Entries recovered from a legacy (pre-v2) shape. */
  migrated: number;
  /** Entries that were malformed and dropped. */
  dropped: number;
  /** Whether the whole payload could not be parsed as cache data. */
  corrupt: boolean;
  /** Format version detected in the payload, when recognizable. */
  fromVersion?: number;
};

export type IconCacheStats = IconCacheLoadStats & {
  /** Number of live entries in memory. */
  size: number;
  /** Number of keys currently being rendered (in-flight dedup). */
  pending: number;
  /** Whether at least one persistence write has succeeded. */
  persisted: boolean;
  /** Number of failed persistence writes (e.g. disk full). */
  writeFailures: number;
  /** Message of the last persistence failure, if any. */
  lastWriteError?: string;
  /** Whether a storage read failed. */
  readError?: string;
};

export type CreateIconSourceCacheOptions = {
  /**
   * Durable storage for the cache. Defaults to a private in-memory store,
   * which keeps the historical `createIconSourceCache()` behavior.
   */
  storage?: IconCacheStorage;
  /**
   * Whether loaded legacy/corrupt payloads are rewritten in the current shape.
   * Defaults to `true` when a storage is configured.
   */
  migrateOnLoad?: boolean;
  /**
   * Debounce interval in milliseconds for background persistence after writes.
   * `0` flushes as a microtask-chained promise. Persistence is always
   * best-effort and never blocks the caller that produced a result.
   */
  persistDelayMs?: number;
  /** Clock used for entry timestamps (mainly for tests). */
  now?: () => number;
  /** Observe persistence failures (disk full, permission, ...). Errors are swallowed internally. */
  onPersistError?: (error: unknown) => void;
  /**
   * Load a synchronously readable storage during construction. Defaults to
   * `true`. Async storages are loaded when {@link IconSourceCache.load} /
   * {@link IconSourceCache.getOrCompute} runs.
   */
  eagerLoad?: boolean;
};

export type IconSourceCache = {
  /**
   * Legacy synchronous lookup of a rendered result.
   */
  get(key: string): ImageResult | undefined;
  /**
   * Legacy synchronous store. Adds the value to the memory cache and schedules
   * a best-effort persistence.
   */
  setValue(key: string, value: ImageResult): void;
  has(key: string): boolean;
  /**
   * Return a cached result, or render it through `compute` once. Concurrent
   * calls for the same key share the same in-flight promise, so one launch
   * renders every icon at most once.
   */
  getOrCompute(key: string, compute: () => ImageResult | Promise<ImageResult>): Promise<ImageResult>;
  /**
   * Synchronous variant used by `getImageSourceSync`. The memoized result is
   * shared with every other consumer.
   */
  getOrComputeSync(key: string, compute: () => ImageResult): ImageResult;
  /** Alias for {@link IconSourceCache.getOrCompute}. */
  remember(key: string, compute: () => ImageResult | Promise<ImageResult>): Promise<ImageResult>;
  /**
   * Pre-render a batch of icons. Keys are deduplicated through
   * {@link IconSourceCache.getOrCompute}, so warm-up and screen entry share
   * the same computation.
   */
  prewarm(
    items: ReadonlyArray<
      | { key: string; compute: () => ImageResult | Promise<ImageResult> }
      | [string, () => ImageResult | Promise<ImageResult>]
    >,
  ): Promise<ImageResult[]>;
  /**
   * Read and normalize the persisted payload. Safe to call repeatedly; the
   * first call wins. `getOrCompute` awaits this automatically.
   */
  load(): Promise<IconCacheLoadStats>;
  /**
   * Serialize the whole memory cache and write it through the storage. Resolves
   * `true` on success and `false` when the storage failed (memory entries are
   * retained and retried on the next flush). Never rejects.
   */
  flush(): Promise<boolean>;
  /** Remove one entry from memory and mark the cache dirty. */
  delete(key: string): boolean;
  /** Drop every entry (memory only; the next flush replaces the file). */
  clear(): void;
  /** Number of live entries in memory. */
  readonly size: number;
  /** Snapshot of diagnostics/counters. */
  stats(): IconCacheStats;
  /** Resolves once the initial storage load has finished. */
  readonly ready: Promise<void>;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * An entry is trustworthy when it carries the rendered image URI. The numeric
 * dimensions are part of {@link ImageResult} but are not required to identify
 * a usable render; malformed wrappers (`null`, strings, `{}`, `{ uri: 1 }`)
 * are rejected so only the affected entry is dropped.
 */
const isImageResult = (value: unknown): value is ImageResult =>
  isPlainObject(value) && typeof value.uri === 'string' && value.uri.length > 0;

const unwrapEntryValue = (raw: unknown): ImageResult | undefined => {
  if (isImageResult(raw)) {
    return raw;
  }
  if (isPlainObject(raw)) {
    const wrapped = raw.value ?? raw.result ?? raw.image ?? raw.data ?? raw.entry;
    if (wrapped !== undefined) {
      return unwrapEntryValue(wrapped);
    }
  }
  return undefined;
};

type NormalizedPayload = {
  entries: Array<[string, ImageResult]>;
  loaded: number;
  migrated: number;
  dropped: number;
  corrupt: boolean;
  fromVersion?: number;
};

/**
 * Parse any payload this cache may encounter:
 * - the current versioned envelope (`{ kind, version: 2, entries }`);
 * - earlier envelopes (`version: 1`, entries as raw results or records);
 * - the original flat shape (`{ "key": ImageResult }`);
 * - array shapes (`[key, ImageResult]`, `[{ key, value }]`).
 *
 * A single bad entry increments `dropped`; an unparseable top-level payload
 * sets `corrupt` instead of throwing, so one fragmented file can never take
 * down the whole batch.
 */
export function normalizeIconCachePayload(raw: string): NormalizedPayload {
  const result: NormalizedPayload = { entries: [], loaded: 0, migrated: 0, dropped: 0, corrupt: false };

  const acceptEntry = (key: string, rawEntry: unknown, legacy: boolean) => {
    const value = unwrapEntryValue(rawEntry);
    if (!value) {
      result.dropped += 1;
      return;
    }
    result.entries.push([key, value]);
    result.loaded += 1;
    if (legacy) {
      result.migrated += 1;
    }
  };

  const acceptContainer = (container: unknown, legacy: boolean) => {
    if (Array.isArray(container)) {
      container.forEach((item) => {
        if (Array.isArray(item) && item.length >= 2 && typeof item[0] === 'string') {
          acceptEntry(item[0], item[1], legacy);
        } else if (isPlainObject(item)) {
          const key = item.key ?? item.name ?? item.id ?? item.cacheKey;
          if (typeof key === 'string') {
            acceptEntry(key, item.value ?? item.result ?? item.image ?? item.data ?? item, legacy);
          } else {
            result.dropped += 1;
          }
        } else {
          result.dropped += 1;
        }
      });
      return;
    }
    if (isPlainObject(container)) {
      Object.entries(container).forEach(([key, entry]) => {
        acceptEntry(key, entry, legacy);
      });
    } else if (container !== undefined && container !== null) {
      result.dropped += 1;
    }
  };

  const trimmed = raw.trim();
  if (trimmed === '') {
    return result;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    result.corrupt = true;
    return result;
  }

  if (Array.isArray(parsed)) {
    acceptContainer(parsed, true);
    return result;
  }

  if (!isPlainObject(parsed)) {
    result.corrupt = true;
    return result;
  }

  const hasEnvelopeMarker = parsed.kind === ICON_CACHE_KIND || typeof parsed.version === 'number';
  const container = parsed.entries ?? parsed.data ?? parsed.items;

  if (hasEnvelopeMarker && container !== undefined) {
    const version = typeof parsed.version === 'number' ? parsed.version : undefined;
    result.fromVersion = version;
    // v2 is the current shape; older (and any readable newer) shapes are
    // normalized through the tolerant reader and re-saved as v2.
    acceptContainer(container, version !== ICON_CACHE_FORMAT_VERSION);
    return result;
  }

  // Legacy flat map: every top-level key is a cache key.
  acceptContainer(parsed, true);
  return result;
}

export function serializeIconCacheEnvelope(entries: ReadonlyMap<string, ImageResult>, now: () => number): string {
  const record: IconCacheEnvelope = {
    kind: ICON_CACHE_KIND,
    version: ICON_CACHE_FORMAT_VERSION,
    entries: {},
  };
  entries.forEach((value, key) => {
    record.entries[key] = { value, savedAt: now(), shapeVersion: ICON_CACHE_FORMAT_VERSION };
  });
  return JSON.stringify(record);
}

export function createIconSourceCache(options: CreateIconSourceCacheOptions = {}): IconSourceCache {
  const storage = options.storage;
  const now = options.now ?? (() => Date.now());
  const persistDelayMs = options.persistDelayMs ?? 0;
  const migrateOnLoad = options.migrateOnLoad ?? storage !== undefined;

  const memory = new Map<string, ImageResult>();
  const inflight = new Map<string, Promise<ImageResult>>();
  const dirty = new Set<string>();

  let loadStats: IconCacheLoadStats = { loaded: 0, migrated: 0, dropped: 0, corrupt: false };
  let readError: string | undefined;
  let persisted = false;
  let writeFailures = 0;
  let lastWriteError: string | undefined;
  let flushChain: Promise<boolean> = Promise.resolve(true);
  let scheduleTimer: ReturnType<typeof setTimeout> | null = null;

  const applyPayload = (raw: string | null | undefined): IconCacheLoadStats => {
    if (raw === null || raw === undefined) {
      return loadStats;
    }
    const normalized = normalizeIconCachePayload(raw);
    normalized.entries.forEach(([key, value]) => {
      if (!memory.has(key)) {
        memory.set(key, value);
      }
    });
    loadStats = {
      loaded: normalized.loaded,
      migrated: normalized.migrated,
      dropped: normalized.dropped,
      corrupt: normalized.corrupt,
      fromVersion: normalized.fromVersion,
    };
    if ((normalized.migrated > 0 || normalized.corrupt) && migrateOnLoad && storage) {
      schedulePersist();
    }
    return loadStats;
  };

  const runFlush = async (): Promise<boolean> => {
    if (!storage) {
      return true;
    }
    try {
      const payload = serializeIconCacheEnvelope(memory, now);
      await storage.write(payload);
      dirty.clear();
      persisted = true;
      lastWriteError = undefined;
      return true;
    } catch (error) {
      writeFailures += 1;
      lastWriteError = error instanceof Error ? error.message : String(error);
      // Retain every entry as dirty so the next successful flush (or the next
      // launch, which recomputes and saves) backfills the whole cache.
      memory.forEach((_value, key) => {
        dirty.add(key);
      });
      options.onPersistError?.(error);
      return false;
    }
  };

  const flush = (): Promise<boolean> => {
    if (scheduleTimer !== null) {
      clearTimeout(scheduleTimer);
      scheduleTimer = null;
    }
    flushChain = flushChain.then(runFlush, runFlush);
    return flushChain;
  };

  const schedulePersist = () => {
    if (!storage) {
      return;
    }
    if (persistDelayMs > 0) {
      if (scheduleTimer !== null) {
        clearTimeout(scheduleTimer);
      }
      scheduleTimer = setTimeout(() => {
        scheduleTimer = null;
        void flush();
      }, persistDelayMs);
      // Do not keep the Node process alive solely for a background write.
      if (typeof scheduleTimer.unref === 'function') {
        scheduleTimer.unref();
      }
    } else {
      void flush();
    }
  };

  // Read once up front: a synchronous storage is applied immediately so the
  // legacy sync path sees persisted entries, while the same read result is
  // awaited by the loader (which also owns rejection handling).
  let initialRead: string | null | undefined | Promise<string | null | undefined> | undefined;
  if (storage && options.eagerLoad !== false) {
    try {
      initialRead = storage.read();
    } catch (error) {
      readError = error instanceof Error ? error.message : String(error);
    }
    if (typeof initialRead === 'string') {
      applyPayload(initialRead);
    }
  }

  const loadPromise: Promise<IconCacheLoadStats> = (async () => {
    if (!storage) {
      return loadStats;
    }
    try {
      const raw = initialRead !== undefined ? await initialRead : await storage.read();
      return applyPayload(typeof raw === 'string' ? raw : null);
    } catch (error) {
      readError = error instanceof Error ? error.message : String(error);
      return loadStats;
    }
  })();

  const ready: Promise<void> = loadPromise.then(() => undefined);

  const rememberValue = (key: string, value: ImageResult) => {
    memory.set(key, value);
    dirty.add(key);
    schedulePersist();
  };

  const getOrCompute = async (key: string, compute: () => ImageResult | Promise<ImageResult>): Promise<ImageResult> => {
    await ready;
    const cached = memory.get(key);
    if (cached) {
      return cached;
    }
    const pending = inflight.get(key);
    if (pending) {
      return pending;
    }
    const computation = Promise.resolve()
      .then(() => compute())
      .then(
        (value) => {
          inflight.delete(key);
          rememberValue(key, value);
          return value;
        },
        (error: unknown) => {
          inflight.delete(key);
          throw error;
        },
      );
    inflight.set(key, computation);
    return computation;
  };

  const getOrComputeSync = (key: string, compute: () => ImageResult): ImageResult => {
    const cached = memory.get(key);
    if (cached) {
      return cached;
    }
    const value = compute();
    rememberValue(key, value);
    return value;
  };

  const prewarm: IconSourceCache['prewarm'] = async (items) => {
    const results = await Promise.all(
      items.map((item) => {
        if (Array.isArray(item)) {
          return getOrCompute(item[0], item[1]);
        }
        const { key, compute } = item;
        return getOrCompute(key, compute);
      }),
    );
    return results;
  };

  const cache: IconSourceCache = {
    get: (key) => memory.get(key),
    setValue: (key, value) => rememberValue(key, value),
    has: (key) => memory.has(key),
    getOrCompute,
    getOrComputeSync,
    remember: getOrCompute,
    prewarm,
    load: () => loadPromise,
    flush,
    delete: (key) => {
      const existed = memory.delete(key);
      if (existed) {
        dirty.add(key);
        schedulePersist();
      }
      return existed;
    },
    clear: () => {
      memory.clear();
      inflight.clear();
      dirty.clear();
      schedulePersist();
    },
    get size() {
      return memory.size;
    },
    stats: () => ({
      ...loadStats,
      size: memory.size,
      pending: inflight.size,
      persisted,
      writeFailures,
      lastWriteError,
      readError,
    }),
    ready,
  };

  return cache;
}

/**
 * Process-wide shared cache. Every icon set and every screen (album, settings,
 * detail) renders through this same instance, so within one launch a given
 * icon key is computed once and both consumers observe the same result.
 *
 * The default instance is memory-only; host applications attach durable
 * storage with {@link configureSharedIconSourceCache} before the first render.
 */
let sharedCache: IconSourceCache | null = null;

export function getSharedIconSourceCache(): IconSourceCache {
  if (!sharedCache) {
    sharedCache = createIconSourceCache();
  }
  return sharedCache;
}

/**
 * Replace the process-wide cache with one configured for durable storage.
 * Returns the new shared instance. Call once at application startup.
 */
export function configureSharedIconSourceCache(options: CreateIconSourceCacheOptions): IconSourceCache {
  sharedCache = createIconSourceCache(options);
  return sharedCache;
}

/**
 * Build the stable cache key for an icon render request.
 *
 * Identity is the icon name within its font/collection scope: the same icon
 * requested from the album and the settings page produces one key. The render
 * parameters are part of the key because size/color/line-height change the
 * rendered bitmap; the font reference keeps different icon sets (which may
 * share glyph names) isolated.
 */
export function createIconRenderCacheKey(
  fontReference: string,
  glyph: string,
  size: number,
  color: string,
  lineHeight?: number,
): string {
  return `${fontReference}\u0000${glyph}\u0000${size}\u0000${String(color)}\u0000${lineHeight ?? ''}`;
}
