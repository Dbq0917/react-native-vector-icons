import type { ImageResult } from '../../../../packages/common/src/create-icon-source-cache';
import { createIconSourceCache } from '../../../../packages/common/src/create-icon-source-cache';
import { getImageSource, getImageSourceSync } from '../../../../packages/common/src/get-image-source';

const syncRender = jest.fn((glyph: string, options: { fontFamily: string }) => ({
  uri: `sync://${options.fontFamily}/${glyph}`,
  width: 20,
  height: 20,
  scale: 2,
}));

const asyncRender = jest.fn(
  async (glyph: string, options: { fontFamily: string }): Promise<ImageResult> => ({
    uri: `async://${options.fontFamily}/${glyph}`,
    width: 20,
    height: 20,
    scale: 2,
  }),
);

jest.mock('../../../../packages/common/src/get-image-library', () => ({
  ensureGetImageAvailable: () => ({
    getImageForFontSync: syncRender,
    getImageForFont: asyncRender,
  }),
}));

describe('图标渲染接线 / get-image-source wiring', () => {
  beforeEach(() => {
    syncRender.mockClear();
    asyncRender.mockClear();
  });

  it('reuses the memoized result for identical render requests across sync and async callers', async () => {
    const cache = createIconSourceCache();

    const first = getImageSourceSync(cache, 'FontAwesome', '\uF00C', { size: 20, color: '#333333' });
    const second = getImageSourceSync(cache, 'FontAwesome', '\uF00C', { size: 20, color: '#333333' });
    const asyncHit = await getImageSource(cache, 'FontAwesome', '\uF00C', { size: 20, color: '#333333' });

    expect(first).toBe(second);
    expect(asyncHit).toBe(first);
    expect(syncRender).toHaveBeenCalledTimes(1);
    expect(asyncRender).not.toHaveBeenCalled();
    expect(first.uri).toBe('sync://FontAwesome/\uF00C');
  });

  it('renders once for concurrent async callers with the same icon and options', async () => {
    const cache = createIconSourceCache();

    const results = await Promise.all([
      getImageSource(cache, 'Ionicons', '\uF200', { size: 40, color: '#e0284f' }),
      getImageSource(cache, 'Ionicons', '\uF200', { size: 40, color: '#e0284f' }),
      getImageSource(cache, 'Ionicons', '\uF200', { size: 40, color: '#e0284f' }),
    ]);

    expect(asyncRender).toHaveBeenCalledTimes(1);
    expect(results.every((result) => result.uri === 'async://Ionicons/\uF200')).toBe(true);
  });

  it('isolates the same glyph name across different font collections', async () => {
    const cache = createIconSourceCache();

    const fontAwesome = await getImageSource(cache, 'FontAwesome', 'home', { size: 20, color: '#000' });
    const ionicons = await getImageSource(cache, 'Ionicons', 'home', { size: 20, color: '#000' });

    expect(asyncRender).toHaveBeenCalledTimes(2);
    expect(fontAwesome.uri).toBe('async://FontAwesome/home');
    expect(ionicons.uri).toBe('async://Ionicons/home');
  });
});
