/**
 * Communication Lab recorder, microphone (2026-12-12): "the mic doesn't take audio on some phones and laptops".
 *   - a level meter the browser keeps asleep (iPhone / some Android) must not throw away a take as silent
 *   - a working meter that hears nothing still does
 *   - the meter's AudioContext is made inside the tap, before the permission prompt
 *   - a microphone can be chosen when there are several; a remembered one that is gone falls back to the default
 *   - each browser refusal gets words a student can act on
 */
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import Recorder from './Recorder';

jest.mock('../../api/communicationApi', () => ({ communicationApi: { send: jest.fn() } }));

// ── fakes ──────────────────────────────────────────────────────────────────
let ctxState: 'running' | 'suspended' = 'running';
let loudness = 0; // what the fake microphone "hears" (0 = silence)
let ctxMadeBeforePrompt = false;
let prompted = false;
const contexts: any[] = [];
class FakeAudioContext {
  state = ctxState;
  constructor() { contexts.push(this); if (!prompted) ctxMadeBeforePrompt = true; }
  resume() { this.state = ctxState; return Promise.resolve(); }
  close() { return Promise.resolve(); }
  createAnalyser() {
    return { fftSize: 1024, getByteTimeDomainData: (b: Uint8Array) => { for (let i = 0; i < b.length; i++) b[i] = 128 + (i % 2 ? 1 : -1) * Math.round(loudness * 127); } };
  }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
}

class FakeRecorder {
  static isTypeSupported = () => true;
  state = 'inactive';
  ondataavailable: any; onstop: any;
  constructor(public stream: any) {}
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['x'], { type: 'video/webm' }) }); this.onstop?.(); }
}

const track = (kind: string, deviceId = 'mic-a') => ({ kind, readyState: 'live', stop: jest.fn(), getSettings: () => ({ deviceId }), onmute: null, onunmute: null, onended: null });
const stream = (deviceId = 'mic-a') => {
  const a = track('audio', deviceId); const v = track('video');
  return { getTracks: () => [a, v], getAudioTracks: () => [a], getVideoTracks: () => [v] };
};

let gum: jest.Mock;
let rafQ: FrameRequestCallback[] = [];
const runFrames = (n = 3) => { for (let i = 0; i < n; i++) { const q = rafQ; rafQ = []; q.forEach((f) => f(performance.now() + i * 500)); } };

beforeEach(() => {
  jest.useFakeTimers();
  ctxState = 'running'; loudness = 0; ctxMadeBeforePrompt = false; prompted = false; contexts.length = 0; rafQ = [];
  localStorage.clear();
  (window as any).AudioContext = FakeAudioContext;
  (window as any).MediaRecorder = FakeRecorder;
  (window as any).requestAnimationFrame = (f: FrameRequestCallback) => { rafQ.push(f); return rafQ.length; };
  (window as any).cancelAnimationFrame = () => {};
  (URL as any).createObjectURL = () => 'blob:take';
  (URL as any).revokeObjectURL = () => {};
  (HTMLMediaElement.prototype as any).play = () => Promise.resolve();
  gum = jest.fn(async (c: any) => { prompted = true; return stream(c?.audio?.deviceId?.exact || 'mic-a'); });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: (c: any) => gum(c),
    enumerateDevices: async () => [
      { kind: 'audioinput', deviceId: 'mic-a', label: 'Laptop microphone' },
      { kind: 'audioinput', deviceId: 'mic-b', label: 'Headset microphone' },
      { kind: 'videoinput', deviceId: 'cam', label: 'Webcam' },
    ],
  } });
});
afterEach(() => { jest.useRealTimers(); });

const today = { date: '2026-12-12', challenge: { _id: 'c1', title: 'Introduce yourself', description: 'Talk about you', minSeconds: 0, maxSeconds: 120 } };
const open = async () => {
  render(<Recorder today={today} maxTakes={2} onDone={() => {}} onClose={() => {}} />);
  await act(async () => { fireEvent.click(screen.getByText(/Turn on camera/)); });
  await act(async () => { await Promise.resolve(); });
};
const recordTake = async () => {
  await act(async () => { fireEvent.click(screen.getByText(/Start take/)); });
  await act(async () => { jest.advanceTimersByTime(3000); }); // countdown
  await act(async () => { runFrames(); jest.advanceTimersByTime(4000); runFrames(); });
  await act(async () => { fireEvent.click(screen.getByText('Stop')); });
};

it('makes the meter inside the tap, before the permission prompt', async () => {
  await open();
  expect(ctxMadeBeforePrompt).toBe(true);
  expect(gum.mock.calls[0][0].audio).toMatchObject({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
});

it('a meter the browser keeps asleep does not throw the take away', async () => {
  ctxState = 'suspended';
  await open();
  await act(async () => { runFrames(); });
  expect(screen.getByText(/does not show a sound level/)).toBeTruthy();
  await recordTake();
  expect(screen.queryByText(/could not hear your voice/)).toBeNull();
  expect(screen.getByText(/Send this take|Send take/)).toBeTruthy();
});

it('a working meter that hears nothing still refuses the take; one that hears a voice keeps it', async () => {
  await open();
  await recordTake();
  expect(screen.getByText(/could not hear your voice/)).toBeTruthy();
  loudness = 0.3;
  await recordTake();
  expect(screen.queryByText(/could not hear your voice/)).toBeNull();
  expect(screen.getByText(/Send this take|Send take/)).toBeTruthy();
});

it('several microphones: a chooser, and the choice is remembered and used', async () => {
  await open();
  const sel = screen.getByLabelText('Microphone') as HTMLSelectElement;
  expect([...sel.options].map((o) => o.textContent)).toEqual(['Laptop microphone', 'Headset microphone']);
  await act(async () => { fireEvent.change(sel, { target: { value: 'mic-b' } }); });
  expect(localStorage.getItem('clx-mic')).toBe('mic-b');
  expect(gum.mock.calls.at(-1)[0].audio.deviceId).toEqual({ exact: 'mic-b' });
});

it('a remembered microphone that is gone falls back to the default one', async () => {
  localStorage.setItem('clx-mic', 'mic-gone');
  gum.mockImplementationOnce(async () => { prompted = true; throw Object.assign(new Error('x'), { name: 'OverconstrainedError' }); });
  await open();
  expect(gum).toHaveBeenCalledTimes(2);
  expect(gum.mock.calls[1][0].audio.deviceId).toBeUndefined();
  expect(localStorage.getItem('clx-mic')).toBeNull();
  expect(screen.getByText(/Start take/)).toBeTruthy();
});

it.each([
  ['NotAllowedError', /Windows Settings/],
  ['NotReadableError', /being used by another app/],
  ['NotFoundError', /No microphone or camera was found/],
])('%s gets a message the student can act on', async (name, words) => {
  gum.mockImplementation(async () => { prompted = true; throw Object.assign(new Error('x'), { name }); });
  await open();
  expect(screen.getByText(words)).toBeTruthy();
});

it('tells the student when another app takes the microphone', async () => {
  await open();
  const s = await gum.mock.results[0].value;
  await act(async () => { s.getAudioTracks()[0].onmute(); });
  expect(screen.getByText(/microphone stopped sending sound/)).toBeTruthy();
});
