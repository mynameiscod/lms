/**
 * Web assignments with outside paste blocked: anything copied inside the assignment — the task text and
 * its links — pastes, as often as needed; text from elsewhere is refused (reported 2026-12-09: "paste
 * stops working after 2 or more times" — links copied from the task were being refused).
 */
import React from 'react';
import { render, act } from '@testing-library/react';
import { useWorkspaceSecurity, DEFAULT_SECURITY } from './workspaceSecurity';

jest.mock('../../api/assignmentApi', () => ({ submissionApi: { recordTabSwitch: jest.fn() } }));

const Harness: React.FC = () => {
  const { layer } = useWorkspaceSecurity({ security: { ...DEFAULT_SECURITY, blockCopyPaste: true }, previewMode: true, onAutoSubmit: () => {} });
  return <div><p id="task">Use this API: https://api.example.com/v1/products</p><textarea id="ed" />{layer}</div>;
};

const fire = (type: 'copy' | 'paste', text?: string) => {
  const e: any = new Event(type, { bubbles: true, cancelable: true });
  if (text !== undefined) Object.defineProperty(e, 'clipboardData', { value: { getData: () => text, files: [] } });
  act(() => { document.getElementById('ed')!.dispatchEvent(e); });
  return e as Event;
};

const selectTask = (from: number, to: number) => {
  const node = document.getElementById('task')!.firstChild!;
  const r = document.createRange(); r.setStart(node, from); r.setEnd(node, to);
  const sel = window.getSelection()!; sel.removeAllRanges(); sel.addRange(r);
};

it('a link copied from the task pastes, every time; text from outside is refused', () => {
  render(<Harness />);
  selectTask(14, 49); // https://api.example.com/v1/products
  fire('copy');
  for (let i = 0; i < 10; i++) expect(fire('paste', 'https://api.example.com/v1/products').defaultPrevented).toBe(false);
  expect(fire('paste', 'const answer = 42; // from ChatGPT').defaultPrevented).toBe(true);
});

it('text selected in a field and copied counts as copied inside', () => {
  render(<Harness />);
  const ta = document.getElementById('ed') as HTMLTextAreaElement;
  ta.value = 'fetch("https://jsonplaceholder.typicode.com/users")';
  ta.focus(); ta.setSelectionRange(7, 49);
  fire('copy');
  expect(fire('paste', 'https://jsonplaceholder.typicode.com/users').defaultPrevented).toBe(false);
});
