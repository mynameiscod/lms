/**
 * Image links in an AI-written web assignment: a dead link is replaced by a placeholder that always
 * loads, and the same swap is applied to the reference page (2026-11-30).
 */
import { checkSuggestedImages, applySwaps, placeholderImage } from '../services/webAssignment/imageLinks';

const LIVE = 'https://images.unsplash.com/photo-live?w=1200';
const DEAD = 'https://images.unsplash.com/photo-made-up?w=1200';

it('keeps a link that loads and replaces one that does not', async () => {
  const probe = jest.fn(async (u: string) => u === LIVE);
  const { images, swaps } = await checkSuggestedImages([
    { name: 'Hero photo', note: 'top of the page', url: LIVE, keywords: 'laptop desk' },
    { name: 'Team', url: DEAD, keywords: 'team meeting' },
    { name: '', url: '' },
  ], probe);
  expect(images).toHaveLength(2);
  expect(images[0]).toEqual({ name: 'Hero photo', note: 'top of the page', url: LIVE, replaced: false });
  expect(images[1].replaced).toBe(true);
  expect(images[1].url).toBe(placeholderImage('team meeting-2'));
  expect(images[1].url).toMatch(/^https:\/\/picsum\.photos\/seed\/team-meeting-2\/1200\/800$/);
  expect(swaps.get(DEAD)).toBe(images[1].url);
});

it('applies the swaps to the reference page', () => {
  const swaps = new Map([[DEAD, 'https://picsum.photos/seed/x/1200/800']]);
  const out = applySwaps([{ name: 'index.html', code: `<img src="${DEAD}"><div style="background:url(${DEAD})">` }], swaps);
  expect(out[0].code).not.toContain(DEAD);
  expect(out[0].code.split('picsum.photos').length - 1).toBe(2);
});

it('copes with no list, and at most five images', async () => {
  expect((await checkSuggestedImages(undefined, async () => true)).images).toEqual([]);
  const many = Array.from({ length: 9 }, (_, i) => ({ name: `P${i}`, url: `https://x.test/${i}.jpg` }));
  expect((await checkSuggestedImages(many, async () => true)).images).toHaveLength(5);
});

it('treats a non-https link as dead without fetching it', async () => {
  const { images } = await checkSuggestedImages([{ name: 'Logo', url: 'javascript:alert(1)' }]);
  expect(images[0].replaced).toBe(true);
});
