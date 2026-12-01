/**
 * Draws the "Match this design" pictures for a track's web assignments: each finished solution is
 * rendered the way the student workspace previews it (style.css and script.js inlined, React 18 +
 * Babel for the React stack, {{img:key}} filled with the real image), and photographed at desktop
 * and phone width. The pictures are written as WebP into seeds/topicLibrary/assets/<track>/designs/
 * and committed; seedTopicLibrary uploads them.
 *
 * LOCAL ONLY — needs Playwright with Chrome and internet (React/Babel/Bootstrap from jsDelivr).
 *
 *   npx ts-node src/scripts/buildTopicLibraryDesigns.ts java-full-stack [MODULE.TOPIC,…]
 */
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { TRACKS } from '../seeds/topicLibrary';
import { assetsDir, fillTokens, designFiles, readAsset } from '../seeds/topicLibrary/webDesign';

const REACT = [
  'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.development.js',
  'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.development.js',
  'https://cdn.jsdelivr.net/npm/@babel/standalone@7.26.4/babel.min.js',
];

/** The same document the workspace preview builds (client webStack.buildPreviewDoc), minus its bridge. */
function previewDoc(stack: string, files: { name: string; code: string }[]) {
  const get = (n: string) => files.find((f) => f.name === n)?.code || '';
  let html = get('index.html') || '<!DOCTYPE html><html><head></head><body></body></html>';
  const css = `<style>\n${get('style.css')}\n</style>`;
  const linkRe = /<link\b[^>]*href\s*=\s*["']?\.?\/?style\.css["']?[^>]*>/i;
  html = linkRe.test(html) ? html.replace(linkRe, () => css) : html.replace(/<\/head>/i, `${css}</head>`);
  if (stack === 'react') {
    html = html.replace(/<script\b[^>]*App\.jsx[^>]*>\s*<\/script>/i, '');
    const libs = REACT.map((s) => `<script src="${s}"></script>`).join('\n');
    html = html.replace(/<\/body>/i, `${libs}\n<script type="text/babel" data-presets="react">\n${get('App.jsx')}\n</script>\n</body>`);
  } else if (stack !== 'html_css') {
    const tag = `<script>\n${get('script.js')}\n</script>`;
    const re = /<script\b[^>]*src\s*=\s*["']?\.?\/?script\.js["']?[^>]*>\s*<\/script>/i;
    html = re.test(html) ? html.replace(re, () => tag) : html.replace(/<\/body>/i, `${tag}</body>`);
  }
  return html;
}

const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

async function main() {
  const [key, only] = process.argv.slice(2);
  const track: any = (TRACKS as any)[key];
  if (!track) { console.error(`Unknown track "${key}"`); process.exit(1); }
  const assetsKey = track.assets || track.code.toLowerCase();
  const outDir = path.join(assetsDir(assetsKey), 'designs');
  fs.mkdirSync(outDir, { recursive: true });
  const pick = only ? new Set(only.split(',')) : null;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ channel: 'chrome' });
  let made = 0;
  for (const m of track.modules) for (const t of m.topics) {
    const a: any = t.assignment;
    const code = `${m.code}.${t.code}`;
    if (a.type !== 'web' || (pick && !pick.has(code))) continue;
    // Images inline as data URLs, so the picture needs nothing uploaded yet.
    const urls: Record<string, string> = {};
    for (const img of a.images || []) {
      const buf = readAsset(assetsKey, `images/${img.file}`);
      if (!buf) throw new Error(`${code}: images/${img.file} missing`);
      urls[img.key.toLowerCase()] = `data:${MIME[img.file.split('.').pop().toLowerCase()] || 'image/png'};base64,${buf.toString('base64')}`;
    }
    const doc = previewDoc(a.stack, a.solution.map((f: any) => ({ ...f, code: fillTokens(f.code, urls) })));
    const [desktop, mobile] = designFiles(code);
    for (const [view, target] of [[{ width: 1280, height: 800, scale: 1 }, desktop], [{ width: 390, height: 844, scale: 2 }, mobile]] as const) {
      const page = await browser.newPage({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.scale });
      const errors: string[] = [];
      page.on('pageerror', (e: any) => errors.push(e.message));
      await page.setContent(doc, { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForTimeout(a.stack === 'react' ? 2500 : 800);
      // Cropped to where the content ends (the document is never shorter than the window, so its
      // height would leave a tall empty band under a short page), at most 2400 px tall.
      const height = await page.evaluate(() => {
        const d: any = (globalThis as any).document;
        let bottom = 0;
        d.body.querySelectorAll('*').forEach((el: any) => { const r = el.getBoundingClientRect(); if (r.width && r.height) bottom = Math.max(bottom, r.bottom + (globalThis as any).scrollY); });
        const pad = parseFloat((globalThis as any).getComputedStyle(d.body).paddingBottom) || 0;
        return Math.min(Math.ceil(bottom + pad + 24), 2400);
      });
      const png = await page.screenshot({ clip: { x: 0, y: 0, width: view.width, height: Math.max(240, height) }, captureBeyondViewport: true });
      await page.close();
      if (errors.length) console.log(`  ⚠ ${code}: ${errors.join(' | ').slice(0, 200)}`);
      const webp = await sharp(png).webp({ quality: 80 }).toBuffer();
      fs.writeFileSync(path.join(assetsDir(assetsKey), target.rel), webp);
    }
    made++;
    console.log(`✓ ${code}`);
  }
  await browser.close();
  console.log(`${made} design(s) drawn into ${outDir}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
