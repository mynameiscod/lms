import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Helpers that turn a Topic Library assignment into what the student workspace expects:
 * descriptions as safe HTML, the design (palette, fonts, images, reference pictures) read from the
 * finished solution, and {{img:key}} tokens swapped for real image links.
 */

/** Where a track's binary content lives (designs/ and images/). Copied into dist by the build. */
export const assetsDir = (trackKey: string) => path.join(__dirname, 'assets', trackKey);

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s: string) => escape(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

/**
 * Plain, Markdown-ish text → HTML for the workspace, which injects descriptions as HTML.
 *
 * ESCAPED FIRST. A description that talks about "<h1>" or "<li>" must show those words, not become a
 * heading or a list — that is exactly what broke the first HTML assignment. Blank lines make
 * paragraphs, "1." lines a numbered list (numbering continues across blank lines), "- " lines a
 * bulleted list, and single line breaks inside a paragraph are kept.
 */
export function textToHtml(text: string): string {
  const blocks = String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((b) => b.replace(/^\n+|\n+$/g, '')).filter((b) => b.trim());
  const out: string[] = [];
  let nextNumber = 1;
  for (const block of blocks) {
    const lines = block.split('\n');
    if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
      const first = Number((/^\s*(\d+)/.exec(lines[0]) || [])[1] || 1);
      const start = first === 1 && out.length && out[out.length - 1].startsWith('<ol') ? nextNumber : first;
      const items = lines.map((l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('');
      // Consecutive numbered blocks read as one list that continues.
      if (out.length && out[out.length - 1].startsWith('<ol') && first !== 1) out[out.length - 1] = out[out.length - 1].replace(/<\/ol>$/, `${items}</ol>`);
      else out.push(`<ol${start !== 1 ? ` start="${start}"` : ''}>${items}</ol>`);
      nextNumber = first + lines.length;
      continue;
    }
    if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
      out.push(`<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*•]\s+/, ''))}</li>`).join('')}</ul>`);
      continue;
    }
    // A heading line ending in ":" followed by list lines ("Requirements:\n1. …") → paragraph + list.
    const listStart = lines.findIndex((l, i) => i > 0 && /^\s*(\d+[.)]|[-*•])\s+/.test(l) && lines.slice(i).every((x) => /^\s*(\d+[.)]|[-*•])\s+/.test(x)));
    if (listStart > 0) {
      out.push(`<p>${lines.slice(0, listStart).map(inline).join('<br>')}</p>`);
      const rest = lines.slice(listStart);
      const ordered = /^\s*\d/.test(rest[0]);
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${rest.map((l) => `<li>${inline(l.replace(/^\s*(\d+[.)]|[-*•])\s+/, ''))}</li>`).join('')}</${tag}>`);
      if (ordered) nextNumber = rest.length + 1;
      continue;
    }
    out.push(`<p>${lines.map(inline).join('<br>')}</p>`);
  }
  return out.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// Design read from the solution
// ─────────────────────────────────────────────────────────────────────────────

type Files = { name: string; code: string }[];

/** All CSS in a solution: style.css, <style> blocks and inline style="" attributes. */
export function cssOf(files: Files): string {
  const html = files.find((f) => f.name === 'index.html')?.code || '';
  const styleBlocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  const inlineStyles = [...html.matchAll(/style\s*=\s*"([^"]*)"/gi)].map((m) => `inline { ${m[1]} }`);
  return [files.find((f) => f.name === 'style.css')?.code || '', ...styleBlocks, ...inlineStyles].join('\n');
}

const PROP_LABEL: Record<string, string> = {
  color: 'text', background: 'background', 'background-color': 'background', 'border-color': 'border',
  border: 'border', 'border-top': 'border', 'border-bottom': 'border', 'border-left': 'border', 'border-right': 'border',
  outline: 'outline', fill: 'icon', 'box-shadow': 'shadow', 'text-decoration-color': 'underline',
};

const normHex = (h: string) => {
  const s = h.toLowerCase();
  return s.length === 4 ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}` : s;
};

/** The palette: each hex colour the CSS uses, named by where it is first used ("h1 text"). */
export function deriveColors(files: Files, max = 8): { name: string; hex: string }[] {
  const css = cssOf(files).replace(/\/\*[\s\S]*?\*\//g, '');
  const seen = new Map<string, string>();
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = rule[1].trim().split(',')[0].trim().replace(/\s+/g, ' ').slice(0, 40);
    if (selector.startsWith('@')) continue;
    for (const decl of rule[2].split(';')) {
      const m = /^\s*([a-z-]+)\s*:\s*(.+)$/i.exec(decl);
      if (!m) continue;
      for (const hx of m[2].match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []) {
        const hex = normHex(hx);
        if (seen.has(hex)) continue;
        const label = PROP_LABEL[m[1].toLowerCase()] || m[1].toLowerCase();
        seen.set(hex, `${selector === 'inline' ? 'Inline' : selector} ${label}`);
      }
    }
  }
  return [...seen.entries()].slice(0, max).map(([hex, name]) => ({ name, hex }));
}

const GENERIC = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'inherit', 'initial', 'ui-sans-serif', '-apple-system', 'blinkmacsystemfont']);

/** The font families the solution names first in each font-family (generic keywords skipped). */
export function deriveFonts(files: Files): { family: string; weights: string }[] {
  const css = cssOf(files);
  const families: string[] = [];
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
    const fam = m[1].split(',').map((x) => x.trim().replace(/^['"]|['"]$/g, '')).find((x) => x && !GENERIC.has(x.toLowerCase()));
    if (fam && !families.includes(fam)) families.push(fam);
  }
  return families.slice(0, 3).map((family) => ({ family, weights: '400;600;700' }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Image tokens
// ─────────────────────────────────────────────────────────────────────────────

export const IMG_TOKEN = /\{\{img:([a-z0-9_-]+)\}\}/gi;

export function fillTokens(text: string, urls: Record<string, string>): string {
  return String(text ?? '').replace(IMG_TOKEN, (whole, key) => urls[key.toLowerCase()] ?? whole);
}

export const sha1 = (buf: Buffer | string) => crypto.createHash('sha1').update(buf).digest('hex');

export const readAsset = (trackKey: string, rel: string): Buffer | null => {
  const file = path.join(assetsDir(trackKey), rel);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
};

/** The design pictures for one topic, as generated by scripts/buildTopicLibraryDesigns.ts. */
export const designFiles = (code: string) => [
  { rel: `designs/${code}-desktop.webp`, name: 'Desktop design' },
  { rel: `designs/${code}-mobile.webp`, name: 'Mobile design' },
];
