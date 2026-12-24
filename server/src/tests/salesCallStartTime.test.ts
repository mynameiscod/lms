import { callStartFromFileName } from '../services/salesCallStartTime';

const up = new Date('2026-12-11T05:40:00.000Z');   // 11:10 IST

describe('callStartFromFileName', () => {
  it('reads the four phone file-name shapes', () => {
    expect(callStartFromFileName('record-1796962628283.wav', new Date('2026-12-11T06:00:00Z')).toISOString()).toBe(new Date(1796962628283).toISOString());
    expect(callStartFromFileName('+919876543210 2026-12-11 11-04-12.m4a', up).toISOString()).toBe('2026-12-11T05:34:12.000Z');
    expect(callStartFromFileName('+919876543210 2026-12-11 11-04-12 (1).m4a', up).toISOString()).toBe('2026-12-11T05:34:12.000Z');
    expect(callStartFromFileName('+919876543210-2612111048.mp3', up).toISOString()).toBe('2026-12-11T05:18:00.000Z');
    expect(callStartFromFileName('Ravi K(00919876543210)_20261211103010.mp3', up).toISOString()).toBe('2026-12-11T05:00:10.000Z');
  });
  it('falls back to the upload time when the name has no time or an impossible one', () => {
    expect(callStartFromFileName('Ravi call.m4a', up)).toEqual(up);
    expect(callStartFromFileName('+919876543210 2026-12-12 11-04-12.m4a', up)).toEqual(up);   // after the upload
    expect(callStartFromFileName('+919876543210 2025-01-01 11-04-12.m4a', up)).toEqual(up);   // far too old
    expect(callStartFromFileName('9876543210-9876543210.mp3', up)).toEqual(up);               // a phone, not a time
  });
});
