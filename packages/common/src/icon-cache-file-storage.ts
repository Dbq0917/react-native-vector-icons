import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { IconCacheStorage } from './create-icon-source-cache';

let tempCounter = 0;

/**
 * File-backed {@link IconCacheStorage} for Node/Jest and other non-RN hosts.
 *
 * Writes are atomic: the payload is serialized to a unique sibling temp file
 * and then renamed over the target. A process killed at any point leaves the
 * previous cache file intact (or a complete new one), so readers never see
 * fragmented JSON. Write errors such as `ENOSPC` propagate to the cache, which
 * treats persistence as best-effort and keeps the in-memory result usable.
 */
export function createFileIconCacheStorage(filePath: string): IconCacheStorage {
  return {
    read() {
      try {
        return readFileSync(filePath, 'utf8');
      } catch (error) {
        if (isNodeError(error) && error.code === 'ENOENT') {
          return null;
        }
        throw error;
      }
    },
    write(serialized: string) {
      const directory = dirname(filePath);
      const tempPath = join(directory, `.${filePath.split(/[\\/]/).pop()}.tmp-${process.pid}-${tempCounter++}`);
      try {
        writeFileSync(tempPath, serialized, { encoding: 'utf8', flag: 'wx' });
        renameSync(tempPath, filePath);
      } catch (error) {
        rmSync(tempPath, { force: true });
        throw error;
      }
    },
  };
}

/**
 * Convenience helper for tests: returns the storage plus the underlying path.
 */
export function createTempFileIconCacheStorage(directory: string, fileName = 'icon-cache.json') {
  const filePath = join(directory, fileName);
  const storage = createFileIconCacheStorage(filePath);
  return { filePath, storage, exists: () => existsSync(filePath) };
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === 'object' && error !== null && 'code' in error;
}
