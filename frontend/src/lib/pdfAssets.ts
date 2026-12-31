const fontCache = new Map<string, Promise<string | null>>();

/** Fetches and base64-encodes a font file once per session, caching the in-flight promise. */
export function loadCachedFontBase64(url: string): Promise<string | null> {
  const existing = fontCache.get(url);
  if (existing) {
    return existing;
  }
  const promise = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    } catch {
      return null;
    }
  })();
  fontCache.set(url, promise);
  return promise;
}

export function imageFormatFromDataUrl(dataUrl: string): 'PNG' | 'JPEG' {
  return dataUrl.toLowerCase().includes('image/jpeg') ? 'JPEG' : 'PNG';
}

export function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 120, height: img.naturalHeight || 50 });
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
