/**
 * Live "lead assigned to you" alert: joins the private room, shows the card, opens the lead, and
 * refreshes the bell. Students never get it.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

const mockHandlers: Record<string, (p?: any) => void> = {};
const mockSocket = {
  connected: true,
  emit: jest.fn(),
  on: (ev: string, fn: any) => { mockHandlers[ev] = fn; },
  off: (ev: string) => { delete mockHandlers[ev]; },
};
let mockRole = 'STAFF';
const mockNavigate = jest.fn();
jest.mock('../../contexts/SocketContext', () => ({ useSocket: () => ({ socket: mockSocket }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: mockRole } }) }));
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

// eslint-disable-next-line import/first
import LeadAssignedAlert from './index';

const mount = () => {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(<LeadAssignedAlert />); });
  return { el, root };
};

beforeEach(() => { Object.keys(mockHandlers).forEach(k => delete mockHandlers[k]); mockSocket.emit.mockClear(); mockNavigate.mockClear(); });

it('shows the alert for staff and opens the lead', () => {
  mockRole = 'STAFF';
  const refresh = jest.fn();
  window.addEventListener('cb:notifications-refresh', refresh);
  const { el, root } = mount();
  expect(mockSocket.emit).toHaveBeenCalledWith('me:join');
  act(() => { mockHandlers['lead:assigned']({ title: '📞 New lead assigned: Sravani', body: 'Call them now.', link: '/leads/abc' }); });
  expect(el.textContent).toContain('New lead assigned: Sravani');
  expect(refresh).toHaveBeenCalled();
  const btn = el.querySelector('.laa-go') as HTMLButtonElement;
  expect(btn.textContent).toContain('Open lead');
  act(() => { btn.click(); });
  expect(mockNavigate).toHaveBeenCalledWith('/leads/abc');
  expect(el.querySelector('.laa-card')).toBeNull();
  act(() => { root.unmount(); });
  window.removeEventListener('cb:notifications-refresh', refresh);
});

it('never listens for a student', () => {
  mockRole = 'STUDENT';
  const { root } = mount();
  expect(mockSocket.emit).not.toHaveBeenCalled();
  expect(mockHandlers['lead:assigned']).toBeUndefined();
  act(() => { root.unmount(); });
});

it('with Lead Alerts on, the alert stays until closed; with it off it goes after 12 s', () => {
  jest.useFakeTimers();
  mockRole = 'STAFF';
  const { el, root } = mount();
  act(() => { mockHandlers['lead:assigned']({ title: '⏰ Not called yet: Priya', body: 'Call now.', link: '/leads/p1', stage: 'remind', sticky: true }); });
  act(() => { mockHandlers['lead:assigned']({ title: '📞 New lead assigned: Ravi', body: '', link: '/leads/r1' }); });
  expect(el.querySelectorAll('.laa-card')).toHaveLength(2);
  expect(el.querySelector('.laa-card.remind')).not.toBeNull();
  act(() => { jest.advanceTimersByTime(13000); });
  expect(el.querySelectorAll('.laa-card')).toHaveLength(1);
  expect(el.textContent).toContain('Not called yet: Priya');
  act(() => { (el.querySelector('.laa-x') as HTMLButtonElement).click(); });
  expect(el.querySelector('.laa-card')).toBeNull();
  act(() => { root.unmount(); });
  jest.useRealTimers();
});

it('a manager alert with a Reassign link says so', () => {
  mockRole = 'STAFF';
  const { el, root } = mount();
  act(() => { mockHandlers['lead:assigned']({ title: "⚠️ Ravi hasn't called Priya", body: '', link: '/leads/p1?reassign=1', stage: 'manager', sticky: true }); });
  expect(el.querySelector('.laa-card.warn')).not.toBeNull();
  expect((el.querySelector('.laa-go') as HTMLElement).textContent).toContain('Open to reassign');
  act(() => { root.unmount(); });
});
