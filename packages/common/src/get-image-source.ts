import type { TextStyle } from 'react-native';

import { createIconRenderCacheKey, type IconSourceCache } from './create-icon-source-cache';
import { DEFAULT_ICON_COLOR, DEFAULT_ICON_SIZE } from './defaults';
import { ensureGetImageAvailable } from './get-image-library';

export type GetImageSourceOptions = {
  size?: number;
  color?: TextStyle['color'];
  lineHeight?: number;
};

const resolveOptions = (
  fontReference: string,
  glyph: string,
  { size = DEFAULT_ICON_SIZE, color = DEFAULT_ICON_COLOR, lineHeight }: GetImageSourceOptions = {},
) => {
  const cacheKey = createIconRenderCacheKey(fontReference, glyph, size, String(color), lineHeight);
  const nativeOptions = {
    fontFamily: fontReference,
    size,
    color: color as string,
    lineHeight,
  };
  return { cacheKey, nativeOptions };
};

export const getImageSourceSync = (
  imageSourceCache: IconSourceCache,
  fontReference: string,
  glyph: string,
  options?: GetImageSourceOptions,
) => {
  const { cacheKey, nativeOptions } = resolveOptions(fontReference, glyph, options);
  return imageSourceCache.getOrComputeSync(cacheKey, () =>
    ensureGetImageAvailable().getImageForFontSync(glyph, nativeOptions),
  );
};

export const getImageSource = async (
  imageSourceCache: IconSourceCache,
  fontReference: string,
  glyph: string,
  options?: GetImageSourceOptions,
) => {
  const { cacheKey, nativeOptions } = resolveOptions(fontReference, glyph, options);
  return imageSourceCache.getOrCompute(cacheKey, () => ensureGetImageAvailable().getImageForFont(glyph, nativeOptions));
};
