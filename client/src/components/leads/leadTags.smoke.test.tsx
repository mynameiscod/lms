/**
 * Smoke test: tags on a lead.
 *   - typing "@ka" in a note lists Kavitha; picking her puts "@Kavitha Reddy " in the text and reports her id
 *   - deleting the name from the text drops her
 *   - a tag shows who asked whom, seen / not seen, replies, and Mark done for the person tagged
 *   - the copy-phone button is for admins only
 */
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import MentionText from './MentionText';
import { TagThread } from './LeadTagsCard';
import CopyPhone from './CopyPhone';

jest.mock('axios', () => ({ __esModule: true, default: { create: () => ({ interceptors: { request: { use: () => 0 } } }) } }));
const mockUser: { current: any } = { current: { _id: 'u2', role: 'STAFF' } };
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser.current }), useOptionalAuth: () => ({ user: mockUser.current }) }));
const mockDone: any[] = [];
jest.mock('../../api/leadMentionApi', () => {
  const actual = jest.requireActual('../../api/leadMentionApi');
  return {
    ...actual,
    leadMentionApi: {
      people: async () => [{ _id: 'u2', name: 'Kavitha Reddy', roleName: 'BDM' }, { _id: 'u3', name: 'Ravi Kumar', roleName: 'BDM' }],
      done: async (id: string, note?: string) => { mockDone.push({ id, note }); return { ...mockTag, status: 'done', doneAt: new Date().toISOString(), doneBy: 'Kavitha Reddy', doneNote: note || '' }; },
      reply: async () => mockTag,
    },
  };
});

const mockTag: any = {
  _id: 't1', leadId: 'l1', leadName: 'Santhosh', text: '@Kavitha Reddy please follow up', source: 'stage_change', status: 'open',
  from: { _id: 'u1', name: 'Siva Prasad' }, to: { _id: 'u2', name: 'Kavitha Reddy' }, seenAt: null, createdAt: new Date().toISOString(),
  replies: [{ _id: 'r1', by: { _id: 'u1', name: 'Siva Prasad' }, text: 'He comes at 5.30', at: new Date().toISOString() }],
};

async function mount(node: React.ReactElement) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<MemoryRouter>{node}</MemoryRouter>); });
  await act(async () => { await new Promise(r => setTimeout(r, 20)); });
  return { el, done: () => { act(() => root.unmount()); el.remove(); } };
}
const type = async (ta: HTMLTextAreaElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, value);
    ta.setSelectionRange(value.length, value.length);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

it('@ lists teammates, picking one tags them, deleting the name untags them', async () => {
  const seen: string[][] = [];
  const Box = () => { const [v, setV] = useState(''); return <MentionText value={v} onChange={setV} onMentionsChange={ids => seen.push(ids)} />; };
  const { el, done } = await mount(<Box />);
  const ta = el.querySelector('textarea') as HTMLTextAreaElement;
  expect(el.textContent).toContain('Type @ to tag a teammate.');
  await type(ta, 'Please call @ka');
  const opts = el.querySelectorAll('[role="option"]');
  expect(opts).toHaveLength(1);
  expect(opts[0].textContent).toContain('Kavitha Reddy');
  await act(async () => { opts[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
  expect(ta.value).toBe('Please call @Kavitha Reddy ');
  expect(seen[seen.length - 1]).toEqual(['u2']);
  expect(el.textContent).toContain('Kavitha Reddy will be told');
  await type(ta, 'Please call ');
  expect(seen[seen.length - 1]).toEqual([]);
  done();
});

it('a tag shows the thread; the person tagged can mark it done', async () => {
  const saved: string[] = [];
  const { el, done } = await mount(<TagThread t={mockTag} me="u2" isAdmin={false} showLead onSaved={(_t, m) => saved.push(m)} />);
  const t = el.textContent || '';
  for (const s of ['Siva Prasad', 'Kavitha Reddy', 'Open', '@Kavitha Reddy please follow up', 'Not seen yet', 'while moving the lead', 'He comes at 5.30', 'Santhosh', 'Mark done']) expect(t).toContain(s);
  const btn = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Mark done'))!;
  await act(async () => { btn.click(); });
  const doneBtn = Array.from(el.querySelectorAll('button')).find(b => b.textContent === 'Done')!;
  await act(async () => { doneBtn.click(); });
  expect(mockDone).toEqual([{ id: 't1', note: undefined }]);
  expect(saved).toEqual(['Marked done']);
  done();
});

it('a stranger sees the tag but cannot reply or finish it', async () => {
  const { el, done } = await mount(<TagThread t={mockTag} me="u9" isAdmin={false} onSaved={() => {}} />);
  expect(el.textContent).not.toContain('Mark done');
  expect(el.querySelector('input[aria-label="Reply"]')).toBeNull();
  done();
});

it('copy phone: admins only', async () => {
  mockUser.current = { _id: 'u2', role: 'STAFF' };
  let r = await mount(<CopyPhone phone="9347945449" />);
  expect(r.el.querySelector('button')).toBeNull();
  r.done();
  mockUser.current = { _id: 'u1', role: 'TENANT_ADMIN' };
  r = await mount(<CopyPhone phone="9347945449" />);
  expect(r.el.querySelector('button')?.getAttribute('title')).toBe('Copy +919347945449');
  r.done();
});
