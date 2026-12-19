/**
 * Refresh on return: reloads once after 30 s+ away, not after a quick flip, not while paused,
 * not while text is typed in a focused field, and never while the page is hidden.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useRefreshOnReturn } from './useRefreshOnReturn';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let hidden = false;
Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });

const Probe: React.FC<{ onRefresh: () => void; paused?: boolean }> = ({ onRefresh, paused }) => {
  useRefreshOnReturn(onRefresh, { paused });
  return <input aria-label="field" />;
};

let now = 1_000_000;
const goAway = () => { hidden = true; document.dispatchEvent(new Event('visibilitychange')); };
const comeBack = (afterMs: number) => {
  now += afterMs;
  hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('focus'));
};

describe('useRefreshOnReturn', () => {
  let host: HTMLDivElement; let root: Root;
  const mount = (el: React.ReactElement) => act(() => { root.render(el); });
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    host = document.createElement('div'); document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); jest.restoreAllMocks(); hidden = false; });

  it('reloads once after being away 30 s or more', () => {
    const fn = jest.fn(); mount(<Probe onRefresh={fn} />);
    goAway(); comeBack(31_000);
    expect(fn).toHaveBeenCalledTimes(1); // visibility + focus together = one reload
  });

  it('does nothing after a quick flip', () => {
    const fn = jest.fn(); mount(<Probe onRefresh={fn} />);
    goAway(); comeBack(5_000);
    expect(fn).not.toHaveBeenCalled();
  });

  it('counts leaving the window (blur) as away too', () => {
    const fn = jest.fn(); mount(<Probe onRefresh={fn} />);
    window.dispatchEvent(new Event('blur')); now += 40_000; window.dispatchEvent(new Event('focus'));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('skips while paused, then reloads on the next return', () => {
    const fn = jest.fn(); mount(<Probe onRefresh={fn} paused />);
    goAway(); comeBack(60_000);
    expect(fn).not.toHaveBeenCalled();
    mount(<Probe onRefresh={fn} paused={false} />);
    goAway(); comeBack(60_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('skips while text is typed in the focused field', () => {
    const fn = jest.fn(); mount(<Probe onRefresh={fn} />);
    const input = host.querySelector('input') as HTMLInputElement;
    input.value = 'half a note'; input.focus();
    goAway(); comeBack(60_000);
    expect(fn).not.toHaveBeenCalled();
  });
});
