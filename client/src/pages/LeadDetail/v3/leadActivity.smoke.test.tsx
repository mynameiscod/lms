/**
 * Lead page redesign (2026-12-12): the assignment history is read from the activity log, and the
 * activity list groups by day, filters by type / person, and pages with "Load more".
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import LeadActivityFeed from './LeadActivityFeed';
import { assignmentHistory } from './LeadSideCards';
import { toRows } from './LeadTimeline';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const now = Date.now();
const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
const user = (firstName: string) => ({ firstName, lastName: '' });

it('reads assignment history newest first, with who did it', () => {
  const h = assignmentHistory([
    { type: 'created', createdAt: ago(100), description: 'Lead created' },
    { type: 'assignment', createdAt: ago(99), description: 'Assigned automatically by round robin' },
    { type: 'assignment', createdAt: ago(50), description: 'Lead assigned to Kavitha Reddy by Siva Prasad' },
    { type: 'assignment', createdAt: ago(10), description: 'Lead assigned to Sreelatha by Deepak (bulk)' },
    { type: 'note', createdAt: ago(5), description: 'not an assignment' },
  ], 'Meta Ads');
  expect(h.map((x) => x.title)).toEqual(['Assigned to Sreelatha', 'Assigned to Kavitha Reddy', 'Assigned automatically', 'Lead created']);
  expect(h[0].by).toBe('by Deepak (bulk)');
  expect(h[3].by).toBe('by Meta Ads (automated)');
});

it('groups by day, filters by type and person, and loads more', () => {
  const acts: any[] = [];
  for (let i = 0; i < 30; i++) acts.push({ _id: `c${i}`, type: 'call', callOutcome: 'answered', callDuration: 504, createdAt: ago(i + 1), createdBy: user('Anusha'), description: `call ${i}` });
  acts.push({ _id: 'w1', type: 'whatsapp', createdAt: ago(0.5), createdBy: user('Rama'), description: 'Sent course details' });
  const rows = toRows(acts, (c) => (c === 'answered' ? 'Answered' : c));

  const div = document.createElement('div');
  document.body.appendChild(div);
  const root = createRoot(div);
  act(() => { root.render(<LeadActivityFeed rows={rows} exportName="lead" />); });

  expect(div.querySelectorAll('.ldx-row')).toHaveLength(25);
  expect(div.textContent).toContain('Today –');
  expect(div.textContent).toContain('8 min 24 sec');
  const more = Array.from(div.querySelectorAll('button')).find((b) => /Load more/.test(b.textContent || ''))!;
  act(() => { more.click(); });
  expect(div.querySelectorAll('.ldx-row')).toHaveLength(31);

  const typeSelect = div.querySelector('select[aria-label="Activity type"]') as HTMLSelectElement;
  act(() => {
    typeSelect.value = 'whatsapp';
    typeSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(div.querySelectorAll('.ldx-row')).toHaveLength(1);
  expect(div.textContent).toContain('By Rama');

  act(() => { root.unmount(); });
});
