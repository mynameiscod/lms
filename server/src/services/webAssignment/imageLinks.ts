/**
 * Image links for an AI-written web assignment.
 *
 * The model suggests photos by URL, and it often invents Unsplash links that were never real. Each
 * link is fetched once; one that does not answer with an image is swapped for a placeholder photo
 * that always loads (picsum.photos, seeded from the image's keywords so the same assignment gets the
 * same photo every time). The swap is applied to the reference page too, so the design picture made
 * from it shows the same photos the student is given.
 */

export interface SuggestedImage { name: string; note?: string; url: string; keywords?: string }
export interface CheckedImage { name: string; note?: string; url: string; replaced: boolean }

export type ImageProbe = (url: string) => Promise<boolean>;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'photo';

export function placeholderImage(seed: string, w = 1200, h = 800): string {
  return `https://picsum.photos/seed/${slug(seed)}/${w}/${h}`;
}

const isHttpUrl = (u: string) => /^https:\/\/[^\s"'<>]+$/i.test(u);

/** Does this URL answer with an image? A GET, since some image hosts refuse HEAD. Times out quickly. */
export const probeImage: ImageProbe = async (url) => {
  if (!isHttpUrl(url)) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; LMS image check)' } });
    const ok = res.ok && /^image\//i.test(res.headers.get('content-type') || '');
    try { await res.body?.cancel(); } catch { /* nothing to cancel */ }
    return ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/** The model's image list, cleaned (at most 5), with every dead link replaced. */
export async function checkSuggestedImages(raw: unknown, probe: ImageProbe = probeImage): Promise<{ images: CheckedImage[]; swaps: Map<string, string> }> {
  const list: SuggestedImage[] = (Array.isArray(raw) ? raw : [])
    .map((r: any) => ({
      name: String(r?.name || '').trim().slice(0, 80),
      note: r?.note ? String(r.note).trim().slice(0, 200) : undefined,
      url: String(r?.url || '').trim(),
      keywords: r?.keywords ? String(r.keywords).trim().slice(0, 60) : undefined,
    }))
    .filter(r => r.name || r.url)
    .slice(0, 5);

  const swaps = new Map<string, string>();
  const results = await Promise.all(list.map(async (img, i) => {
    const ok = await probe(img.url);
    if (ok) return { name: img.name || `Image ${i + 1}`, note: img.note, url: img.url, replaced: false };
    const url = placeholderImage(`${img.keywords || img.name || 'photo'}-${i + 1}`);
    if (img.url) swaps.set(img.url, url);
    return { name: img.name || `Image ${i + 1}`, note: img.note, url, replaced: true };
  }));
  return { images: results, swaps };
}

/** The same swaps applied to a page's files, so a dead link in the reference page is replaced as well. */
export function applySwaps<T extends { code: string }>(files: T[], swaps: Map<string, string>): T[] {
  if (!swaps.size) return files;
  return files.map(f => {
    let code = f.code;
    swaps.forEach((to, from) => { code = code.split(from).join(to); });
    return { ...f, code };
  });
}
