import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  configureSharedIconSourceCache,
  createIconRenderCacheKey,
  createIconSourceCache,
  createMemoryIconCacheStorage,
  getSharedIconSourceCache,
  ICON_CACHE_FORMAT_VERSION,
  type IconCacheStorage,
  type ImageResult,
  normalizeIconCachePayload,
} from '../../../../packages/common/src/create-icon-source-cache';
import { createFileIconCacheStorage } from '../../../../packages/common/src/icon-cache-file-storage';

const makeResult = (name: string, size = 20): ImageResult => ({
  uri: `file:///icon-cache/${name}-${size}.png`,
  width: size,
  height: size,
  scale: 2,
});

/** Counting renderer that mimics the expensive native glyph-to-image call. */
const createCountingRenderer = (delayMs = 0) => {
  const calls: string[] = [];
  const render = jest.fn(async (name: string): Promise<ImageResult> => {
    calls.push(name);
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return makeResult(name);
  });
  return { render, calls };
};

/** A storage backend backed by a plain string, with optional failure injection. */
type FakeStorage = IconCacheStorage & {
  raw: string | null;
  writes: number;
  spaceFull: boolean;
  failWith?: Error;
};

const createFakeStorage = (initial: string | null = null): FakeStorage => {
  const backend: { raw: string | null; writes: number; spaceFull: boolean; failWith?: Error } = {
    raw: initial,
    writes: 0,
    spaceFull: false,
  };
  const storage: FakeStorage = {
    get raw() {
      return backend.raw;
    },
    set raw(value: string | null) {
      backend.raw = value;
    },
    get writes() {
      return backend.writes;
    },
    get spaceFull() {
      return backend.spaceFull;
    },
    set spaceFull(value: boolean) {
      backend.spaceFull = value;
    },
    get failWith() {
      return backend.failWith;
    },
    set failWith(value: Error | undefined) {
      backend.failWith = value;
    },
    read: () => backend.raw,
    write: (serialized: string) => {
      backend.writes += 1;
      if (backend.spaceFull) {
        throw backend.failWith ?? Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
      }
      backend.raw = serialized;
    },
  };
  return storage;
};

const ICON_NAMES = Array.from({ length: 40 }, (_, index) => `icon-${index + 1}`);
const FIRST_ICON = ICON_NAMES[0] ?? 'icon-1';
const EIGHTH_ICON = ICON_NAMES[7] ?? 'icon-8';

describe('图标缓存组 / icon source cache', () => {
  describe('一次启动里同一图标只算一次', () => {
    it('renders each of the 40 icons exactly once when album and settings request them together', async () => {
      const cache = createIconSourceCache({ storage: createMemoryIconCacheStorage() });
      const { render, calls } = createCountingRenderer();

      const album = ICON_NAMES.map((name) => cache.getOrCompute(name, () => render(name)));
      const settings = ICON_NAMES.map((name) => cache.getOrCompute(name, () => render(name)));

      const [albumResults, settingsResults] = await Promise.all([Promise.all(album), Promise.all(settings)]);

      expect(render).toHaveBeenCalledTimes(40);
      expect(calls.sort()).toEqual([...ICON_NAMES].sort());
      expect(albumResults).toHaveLength(40);
      expect(settingsResults).toHaveLength(40);
      expect(settingsResults[0]).toBe(albumResults[0]);
      expect(cache.size).toBe(40);
    });

    it('coalesces concurrent requests for the same name into one in-flight render', async () => {
      const cache = createIconSourceCache();
      let resolveRender: (value: ImageResult) => void = () => {};
      const render = jest.fn(
        () =>
          new Promise<ImageResult>((resolve) => {
            resolveRender = resolve;
          }),
      );

      const requests = Array.from({ length: 10 }, () => cache.getOrCompute('same-icon', render));
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(render).toHaveBeenCalledTimes(1);
      expect(cache.stats().pending).toBe(1);

      const result = makeResult('same-icon');
      resolveRender(result);
      const values = await Promise.all(requests);

      expect(render).toHaveBeenCalledTimes(1);
      expect(values.every((value) => value === result)).toBe(true);
      expect(cache.stats().pending).toBe(0);
      expect(cache.get('same-icon')).toBe(result);
    });

    it('shares the process-wide singleton between screens', async () => {
      const shared = getSharedIconSourceCache();
      const key = `singleton-${Date.now()}`;
      const { render } = createCountingRenderer();

      const albumValue = await shared.getOrCompute(key, () => render(key));
      const settingsValue = await shared.getOrCompute(key, () => render(key));

      expect(render).toHaveBeenCalledTimes(1);
      expect(settingsValue).toBe(albumValue);
      expect(getSharedIconSourceCache()).toBe(shared);
    });

    it('keeps sync and async readers on the same memoized copy', () => {
      const cache = createIconSourceCache();
      const syncRender = jest.fn(() => makeResult('sync-icon'));

      const syncValue = cache.getOrComputeSync('sync-icon', syncRender);
      const syncAgain = cache.getOrComputeSync('sync-icon', syncRender);

      expect(syncRender).toHaveBeenCalledTimes(1);
      expect(syncAgain).toBe(syncValue);
      expect(cache.get('sync-icon')).toBe(syncValue);
    });
  });

  describe('冷启动与持久化', () => {
    it('serves the whole batch from storage on a cold start without re-rendering', async () => {
      const storage = createFakeStorage();
      const firstLaunch = createIconSourceCache({ storage });
      const firstRenderer = createCountingRenderer();

      await firstLaunch.prewarm(ICON_NAMES.map((name) => ({ key: name, compute: () => firstRenderer.render(name) })));
      await firstLaunch.flush();
      expect(storage.writes).toBeGreaterThan(0);
      expect(storage.raw).toContain(`"version":${ICON_CACHE_FORMAT_VERSION}`);

      // Simulate a cold start: a brand new cache instance over the same store.
      const coldLaunch = createIconSourceCache({ storage });
      const coldRenderer = createCountingRenderer();
      const results = await coldLaunch.prewarm(
        ICON_NAMES.map((name) => ({ key: name, compute: () => coldRenderer.render(name) })),
      );

      const stats = coldLaunch.stats();
      expect(coldRenderer.render).not.toHaveBeenCalled();
      expect(results).toHaveLength(40);
      expect(stats.loaded).toBe(40);
      expect(results[0]?.uri).toBe(makeResult(FIRST_ICON).uri);
    });

    it('persists through an atomic temp-file-and-rename adapter', async () => {
      const directory = mkdtempSync(join(tmpdir(), 'rnvi-icon-cache-'));
      try {
        const filePath = join(directory, 'icon-cache.json');
        const storage = createFileIconCacheStorage(filePath);
        const cache = createIconSourceCache({ storage });

        await cache.prewarm(ICON_NAMES.slice(0, 40).map((name) => ({ key: name, compute: () => makeResult(name) })));
        const flushed = await cache.flush();

        expect(flushed).toBe(true);
        const onDisk = JSON.parse(readFileSync(filePath, 'utf8'));
        expect(onDisk.version).toBe(ICON_CACHE_FORMAT_VERSION);
        expect(Object.keys(onDisk.entries)).toHaveLength(40);
        expect(readFileSync(filePath, 'utf8')).not.toContain('.tmp-');

        const coldCache = createIconSourceCache({ storage });
        const renderer = createCountingRenderer();
        const value = await coldCache.getOrCompute(EIGHTH_ICON, () => renderer.render(EIGHTH_ICON));
        expect(renderer.render).not.toHaveBeenCalled();
        expect(value.uri).toBe(makeResult(EIGHTH_ICON).uri);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    });

    it('backfills entries when a later flush succeeds after ENOSPC failures', async () => {
      const storage = createFakeStorage();
      storage.spaceFull = true;
      storage.failWith = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
      const onError = jest.fn();
      const cache = createIconSourceCache({ storage, onPersistError: onError });
      const renderer = createCountingRenderer();

      // The UI result must be available immediately even though saving fails.
      const result = await cache.getOrCompute('full-icon', () => renderer.render('full-icon'));
      expect(result.uri).toBe(makeResult('full-icon').uri);
      expect(renderer.render).toHaveBeenCalledTimes(1);

      // Background/forced writes kept failing while the disk was full.
      const failedFlush = await cache.flush();
      expect(failedFlush).toBe(false);
      expect(cache.stats().writeFailures).toBeGreaterThan(0);
      expect(onError).toHaveBeenCalled();
      // The displayed value keeps coming from memory without a re-render.
      expect(await cache.getOrCompute('full-icon', () => renderer.render('full-icon'))).toBe(result);
      expect(renderer.render).toHaveBeenCalledTimes(1);

      // Space frees up: the next successful write carries the whole entry.
      storage.spaceFull = false;
      const recoveredFlush = await cache.flush();
      expect(recoveredFlush).toBe(true);
      expect(cache.stats().writeFailures).toBeGreaterThan(0);

      const nextLaunch = createIconSourceCache({ storage });
      const nextRenderer = createCountingRenderer();
      const recovered = await nextLaunch.getOrCompute('full-icon', () => nextRenderer.render('full-icon'));
      expect(nextRenderer.render).not.toHaveBeenCalled();
      expect(recovered).toEqual(result);
    });

    it('never blocks callers on a storage write that rejects synchronously', async () => {
      const storage: IconCacheStorage = {
        read: () => null,
        write: () => {
          throw new Error('disk full');
        },
      };
      const cache = createIconSourceCache({ storage });
      const start = Date.now();
      const value = await cache.getOrCompute('fast-icon', () => makeResult('fast-icon'));
      expect(Date.now() - start).toBeLessThan(1000);
      expect(value.uri).toBe(`file:///icon-cache/fast-icon-20.png`);
      await expect(cache.flush()).resolves.toBe(false);
    });
  });

  describe('碎片与坏条目隔离', () => {
    it('recovers from a fragmented/truncated payload instead of losing the batch', async () => {
      const fragments: Array<{ raw: string; corrupt: boolean }> = [
        { raw: '{not valid json', corrupt: true },
        {
          raw: '{"kind":"react-native-vector-icons/icon-source-cache","version":2,"entries":{"a":{"value":{"uri":"x"}}',
          corrupt: true,
        },
        { raw: '', corrupt: false },
        { raw: '   ', corrupt: false },
        { raw: '42', corrupt: true },
        { raw: '"a string"', corrupt: true },
      ];
      for (const { raw: fragment, corrupt: expectedCorrupt } of fragments) {
        const storage = createFakeStorage(fragment);
        const cache = createIconSourceCache({ storage });
        // Construction with a sync storage loads eagerly; corrupt payloads are
        // reported but never throw.
        expect(() => cache.get('anything')).not.toThrow();
        const loaded = await cache.load();
        expect(loaded.corrupt).toBe(expectedCorrupt);
        const renderer = createCountingRenderer();
        const value = await cache.getOrCompute('rebuild-icon', () => renderer.render('rebuild-icon'));
        expect(value.uri).toBe(makeResult('rebuild-icon').uri);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        await cache.flush();
        // The repaired file is a valid current-shape envelope.
        const reparsed = JSON.parse(storage.raw ?? '{}');
        expect(reparsed.version).toBe(ICON_CACHE_FORMAT_VERSION);
        expect(reparsed.entries['rebuild-icon']).toBeDefined();
      }
    });

    it('drops only malformed entries while keeping every valid sibling', () => {
      const legacyGood = makeResult('good-one');
      const payload = JSON.stringify({
        kind: 'react-native-vector-icons/icon-source-cache',
        version: ICON_CACHE_FORMAT_VERSION,
        entries: {
          goodOne: { value: legacyGood, savedAt: 1 },
          goodRaw: makeResult('good-raw'),
          nullEntry: null,
          stringEntry: 'oops',
          emptyObject: {},
          badUri: { uri: 123, width: 1 },
          wrappedBad: { value: { notAnImage: true } },
          goodTwo: makeResult('good-two'),
        },
      });
      const normalized = normalizeIconCachePayload(payload);
      const keys = normalized.entries.map(([key]) => key).sort();

      expect(keys).toEqual(['goodOne', 'goodRaw', 'goodTwo']);
      expect(normalized.dropped).toBe(5);
      expect(normalized.loaded).toBe(3);

      const cache = createIconSourceCache({ storage: createFakeStorage(payload) });
      expect(cache.get('goodOne')).toEqual(legacyGood);
      expect(cache.get('goodRaw')?.uri).toBe(makeResult('good-raw').uri);
      expect(cache.get('goodTwo')?.uri).toBe(makeResult('good-two').uri);
      expect(cache.get('nullEntry')).toBeUndefined();
      expect(cache.stats().dropped).toBe(5);
    });

    it('tolerates a storage read failure and still renders', async () => {
      const storage: IconCacheStorage = {
        read: () => Promise.reject(new Error('storage unavailable')),
        write: () => undefined,
      };
      const cache = createIconSourceCache({ storage });
      const value = await cache.getOrCompute('read-fail-icon', () => makeResult('read-fail-icon'));
      expect(value.uri).toBe(makeResult('read-fail-icon').uri);
      expect(cache.stats().readError).toContain('storage unavailable');
    });
  });

  describe('旧形状迁移', () => {
    it('reads the original flat map shape and upgrades it to the v2 envelope', async () => {
      const flat = {
        home: makeResult('home', 24),
        settings: makeResult('settings', 24),
        album: makeResult('album', 24),
      };
      const storage = createFakeStorage(JSON.stringify(flat));
      const cache = createIconSourceCache({ storage });
      const stats = await cache.load();

      expect(stats.migrated).toBe(3);
      expect(stats.loaded).toBe(3);
      expect(cache.get('home')).toEqual(flat.home);
      expect(cache.get('settings')).toEqual(flat.settings);

      await cache.flush();
      const upgraded = JSON.parse(storage.raw ?? '{}');
      expect(upgraded.kind).toBe('react-native-vector-icons/icon-source-cache');
      expect(upgraded.version).toBe(ICON_CACHE_FORMAT_VERSION);
      expect(Object.keys(upgraded.entries).sort()).toEqual(['album', 'home', 'settings']);

      const afterUpgrade = createIconSourceCache({ storage });
      expect(afterUpgrade.stats().loaded).toBe(3);
      expect(afterUpgrade.get('settings')).toEqual(flat.settings);
    });

    it('reads older versioned envelopes with raw or wrapped entries', () => {
      const v1Raw = JSON.stringify({
        version: 1,
        entries: {
          oldRaw: makeResult('old-raw'),
        },
      });
      const v1Wrapped = JSON.stringify({
        kind: 'react-native-vector-icons/icon-source-cache',
        version: 1,
        entries: {
          oldWrapped: { value: makeResult('old-wrapped'), savedAt: 1 },
          oldResultWrapper: { result: makeResult('old-result-wrapper') },
        },
      });
      const tupleArray = JSON.stringify([
        ['arrayIcon', makeResult('array-icon')],
        { key: 'objectKeyIcon', value: makeResult('object-key-icon') },
      ]);

      const fromV1Raw = normalizeIconCachePayload(v1Raw);
      expect(fromV1Raw.fromVersion).toBe(1);
      expect(fromV1Raw.migrated).toBe(1);
      expect(fromV1Raw.entries[0]?.[0]).toBe('oldRaw');

      const fromV1Wrapped = normalizeIconCachePayload(v1Wrapped);
      expect(fromV1Wrapped.entries.map(([key]) => key).sort()).toEqual(['oldResultWrapper', 'oldWrapped']);
      expect(fromV1Wrapped.dropped).toBe(0);

      const fromArray = normalizeIconCachePayload(tupleArray);
      expect(fromArray.entries.map(([key]) => key).sort()).toEqual(['arrayIcon', 'objectKeyIcon']);
    });
  });

  describe('同名身份与键', () => {
    it('treats the same name within one font/scope as the same key', () => {
      const keyA = createIconRenderCacheKey('FontAwesome', '\uF00C', 20, '#333333');
      const keyB = createIconRenderCacheKey('FontAwesome', '\uF00C', 20, '#333333');
      const otherColor = createIconRenderCacheKey('FontAwesome', '\uF00C', 20, '#ff0000');
      const otherSize = createIconRenderCacheKey('FontAwesome', '\uF00C', 24, '#333333');
      const otherName = createIconRenderCacheKey('FontAwesome', '\uF00D', 20, '#333333');
      const otherSet = createIconRenderCacheKey('Ionicons', '\uF00C', 20, '#333333');

      expect(keyA).toBe(keyB);
      expect(keyA).not.toBe(otherColor);
      expect(keyA).not.toBe(otherSize);
      expect(keyA).not.toBe(otherName);
      expect(keyA).not.toBe(otherSet);
    });

    it('dedups by name even when two pages build independent render closures', async () => {
      const cache = createIconSourceCache({ storage: createMemoryIconCacheStorage() });
      let nativeRenders = 0;
      const albumRenderer = async (name: string) => {
        nativeRenders += 1;
        return makeResult(name);
      };
      const settingsRenderer = async (name: string) => {
        nativeRenders += 1;
        return makeResult(name);
      };

      await Promise.all([
        cache.getOrCompute('shared-home', () => albumRenderer('shared-home')),
        cache.getOrCompute('shared-home', () => settingsRenderer('shared-home')),
        cache.getOrCompute('shared-star', () => albumRenderer('shared-star')),
        cache.getOrCompute('shared-star', () => settingsRenderer('shared-star')),
      ]);

      expect(nativeRenders).toBe(2);
      expect(cache.size).toBe(2);
    });

    it('remove/clear invalidate the memoized copy and allow recompute', async () => {
      const cache = createIconSourceCache();
      const renderer = createCountingRenderer();

      await cache.getOrCompute('ephemeral', () => renderer.render('ephemeral'));
      expect(renderer.render).toHaveBeenCalledTimes(1);
      expect(cache.delete('ephemeral')).toBe(true);
      await cache.getOrCompute('ephemeral', () => renderer.render('ephemeral'));
      expect(renderer.render).toHaveBeenCalledTimes(2);

      cache.clear();
      expect(cache.size).toBe(0);
      await cache.getOrCompute('ephemeral', () => renderer.render('ephemeral'));
      expect(renderer.render).toHaveBeenCalledTimes(3);
    });
  });

  describe('共享配置', () => {
    it('configureSharedIconSourceCache replaces the singleton used by the app', async () => {
      const storage = createFakeStorage();
      const configured = configureSharedIconSourceCache({ storage });
      const renderer = createCountingRenderer();

      await configured.getOrCompute('configured-icon', () => renderer.render('configured-icon'));
      await configured.flush();

      expect(getSharedIconSourceCache()).toBe(configured);
      expect(storage.raw).toContain('configured-icon');

      // Restore the default memory-only singleton for later suites.
      configureSharedIconSourceCache({});
    });
  });
});
