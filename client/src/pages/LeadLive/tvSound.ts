/**
 * TV mode sounds (no audio files). Browsers start sound only after a click or key press on the
 * page, so the first one "unlocks" a shared AudioContext; `isUnlocked()` tells the TV whether to
 * show "Click once to turn on sound".
 */
let ctx: AudioContext | null = null;
let unlocked = false;
const listeners = new Set<() => void>();

function context(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
    }
    return ctx;
  } catch { return null; }
}

/** Call from a click / key press. */
export function unlockSound() {
  const c = context();
  if (!c) return;
  const done = () => { if (!unlocked) { unlocked = true; listeners.forEach((f) => f()); } };
  if (c.state === 'suspended') c.resume().then(done).catch(() => undefined); else done();
}
export const isUnlocked = () => unlocked && !!ctx && ctx.state === 'running';
export function onUnlock(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

/** Three strong buzzes (about 1.5 s): heard across an office. volume 0–100. */
export function buzzer(volume = 80) {
  const c = context(); if (!c || c.state !== 'running') return;
  const peak = Math.max(0, Math.min(1, volume / 100)) * 0.35;
  [0, 0.5, 1.0].forEach((t0) => {
    const start = c.currentTime + t0;
    const g = c.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.02);
    g.gain.setValueAtTime(peak, start + 0.32);
    g.gain.linearRampToValueAtTime(0, start + 0.38);
    g.connect(c.destination);
    // Two detuned square waves: a harsh, unmistakable buzz rather than a tone.
    [196, 203].forEach((f) => {
      const o = c.createOscillator();
      o.type = 'square'; o.frequency.value = f;
      o.connect(g); o.start(start); o.stop(start + 0.4);
    });
  });
}

/** A soft three-note chime. */
export function chime(volume = 80) {
  const c = context(); if (!c || c.state !== 'running') return;
  const peak = Math.max(0, Math.min(1, volume / 100)) * 0.25;
  [0, 0.2, 0.4].forEach((t0, i) => {
    const start = c.currentTime + t0;
    const o = c.createOscillator(); const g = c.createGain();
    o.frequency.value = [659, 784, 1046][i];
    g.gain.setValueAtTime(peak, start); g.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
    o.connect(g); g.connect(c.destination); o.start(start); o.stop(start + 0.5);
  });
}

export function playTvSound(kind: 'buzzer' | 'chime' | 'off', volume: number) {
  if (kind === 'buzzer') buzzer(volume); else if (kind === 'chime') chime(volume);
}
