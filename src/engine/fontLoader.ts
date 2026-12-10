const loadedFontKeys = new Set<string>();
const pendingFontLoads = new Map<string, Promise<void>>();

export function getFontKey(family: string, weight: number): string {
  return `${family}|${weight}`;
}

export function isFontLoaded(family: string, weight: number): boolean {
  return loadedFontKeys.has(getFontKey(family, weight));
}

/**
 * Ensures the given font family + weight is loaded via the CSS Font Loading API
 * before glyph metrics/anchors are sampled.
 */
export async function ensureFontLoaded(family: string, weight: number): Promise<void> {
  const key = getFontKey(family, weight);
  if (loadedFontKeys.has(key)) return;
  const existing = pendingFontLoads.get(key);
  if (existing) return existing;

  const p = (async () => {
    try {
      if (typeof document !== 'undefined' && 'fonts' in document) {
        await document.fonts.load(`${weight} 64px ${family}`);
        await document.fonts.ready;
      }
    } catch {
      // Ignore font load errors for missing/offline fonts; mark ready so UI doesn't stall
    } finally {
      loadedFontKeys.add(key);
      pendingFontLoads.delete(key);
    }
  })();

  pendingFontLoads.set(key, p);
  return p;
}
