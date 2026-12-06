export type { CreateIconSetOptions, IconComponent, IconProps } from './create-icon-set';
export { createIconSet } from './create-icon-set';
export type {
  CreateIconSourceCacheOptions,
  IconCacheEntry,
  IconCacheEnvelope,
  IconCacheKeyValueStore,
  IconCacheLoadStats,
  IconCacheStats,
  IconCacheStorage,
  IconSourceCache,
  ImageResult,
} from './create-icon-source-cache';
export {
  configureSharedIconSourceCache,
  createIconRenderCacheKey,
  createIconSourceCache,
  createKeyValueIconCacheStorage,
  createMemoryIconCacheStorage,
  getSharedIconSourceCache,
  ICON_CACHE_FORMAT_VERSION,
  ICON_CACHE_KIND,
  normalizeIconCachePayload,
  serializeIconCacheEnvelope,
} from './create-icon-source-cache';
export { DEFAULT_ICON_COLOR, DEFAULT_ICON_SIZE } from './defaults';
export {
  isDynamicLoadingEnabled,
  isDynamicLoadingSupported,
  setDynamicLoadingEnabled,
  setDynamicLoadingErrorCallback,
} from './dynamicLoading/dynamic-loading-setting';
