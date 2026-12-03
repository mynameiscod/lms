/**
 * 2026-12-03 incident: the 5-minute Meta recovery sync froze silently (a run never finished, so every
 * later tick skipped) and leads waited at Meta for up to 10 h. These cover the three guards.
 */
import { EventEmitter } from 'events';

let state: any;
const notify = jest.fn();
jest.mock('../models/MetaSyncState', () => ({ __esModule: true, default: {
  findOne: jest.fn(() => ({ select: () => ({ lean: async () => state }) })),
  updateOne: jest.fn(async (_q: any, u: any) => { Object.assign(state, u.$set || {}); for (const k of Object.keys(u.$unset || {})) delete state[k]; return { matchedCount: 1 }; }),
} }));
jest.mock('../models/LeadSourceConfig', () => ({ __esModule: true, default: { find: () => ({ select: () => ({ lean: async () => [{ tenantId: 't1' }] }) }) } }));
jest.mock('../controllers/leadSourceConfigController', () => ({ getDecryptedTokens: async () => null }));
jest.mock('../models/User', () => ({ __esModule: true, default: { find: () => ({ select: () => ({ lean: async () => [{ _id: 'a1' }, { _id: 'a2' }] }) }) } }));
jest.mock('../notifications/notificationService', () => ({ createNotifications: (...a: any[]) => notify(...a) }));

import { checkMetaSyncHealth, isMetaSyncStale } from '../services/metaRecoveryService';
import { withWatchdog } from '../jobs/metaRecoveryCron';

const MIN = 60000;
beforeEach(() => { notify.mockReset(); jest.spyOn(console, 'warn').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {}); });

describe('isMetaSyncStale', () => {
  const now = Date.parse('2026-12-03T05:00:00Z');
  it('is fresh within 15 minutes and stale after', () => {
    expect(isMetaSyncStale({ lastSuccessAt: new Date(now - 14 * MIN) }, now)).toBe(false);
    expect(isMetaSyncStale({ lastSuccessAt: new Date(now - 16 * MIN) }, now)).toBe(true);
  });
  it('does not alarm before the first ever check', () => {
    expect(isMetaSyncStale({}, now)).toBe(false);
    expect(isMetaSyncStale(null, now)).toBe(false);
  });
});

describe('checkMetaSyncHealth', () => {
  const now = new Date('2026-12-03T05:00:00Z');
  it('tells admins once when sync stops, not again on the next check', async () => {
    state = { lastSuccessAt: new Date(now.getTime() - 60 * MIN) };
    await checkMetaSyncHealth(now);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][1]).toEqual(['a1', 'a2']);
    expect(notify.mock.calls[0][3]).toBe('Meta leads are not coming in');
    expect(notify.mock.calls[0][5]).toBe('/lead-sources');
    await checkMetaSyncHealth(new Date(now.getTime() + 5 * MIN));
    expect(notify).toHaveBeenCalledTimes(1);
  });
  it('reminds after 3 hours if still broken', async () => {
    state = { lastSuccessAt: new Date(now.getTime() - 60 * MIN), alertSentAt: new Date(now.getTime() - 181 * MIN) };
    await checkMetaSyncHealth(now);
    expect(notify).toHaveBeenCalledTimes(1);
  });
  it('says so once when leads arrive again, and clears the alert', async () => {
    state = { lastSuccessAt: new Date(now.getTime() - 2 * MIN), alertSentAt: new Date(now.getTime() - 30 * MIN) };
    await checkMetaSyncHealth(now);
    expect(notify.mock.calls[0][3]).toBe('Meta leads are coming in again');
    expect(state.alertSentAt).toBeUndefined();
    await checkMetaSyncHealth(now);
    expect(notify).toHaveBeenCalledTimes(1);
  });
  it('stays quiet when healthy', async () => {
    state = { lastSuccessAt: new Date(now.getTime() - 3 * MIN) };
    await checkMetaSyncHealth(now);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('withWatchdog (scheduler)', () => {
  it('lets the scheduler move on when a run never finishes', async () => {
    jest.useFakeTimers();
    const stuck = jest.fn();
    const done = withWatchdog(new Promise(() => {}), 6 * MIN, stuck);
    jest.advanceTimersByTime(6 * MIN);
    await done;
    expect(stuck).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
  it('finishes normally (and survives a failed run) without calling the stuck handler', async () => {
    const stuck = jest.fn();
    await withWatchdog(Promise.resolve(), 6 * MIN, stuck);
    await withWatchdog(Promise.reject(new Error('Meta down')), 6 * MIN, stuck);
    expect(stuck).not.toHaveBeenCalled();
  });
});

describe('graphGet always settles', () => {
  afterEach(() => { jest.resetModules(); jest.dontMock('https'); });
  function loadWith(behaviour: (resp: any, req: any) => void) {
    jest.doMock('https', () => ({ __esModule: true, default: { get: (_url: string, cb: (r: any) => void) => {
      const req: any = new EventEmitter(); req.setTimeout = () => req; req.destroy = () => {};
      const resp: any = new EventEmitter();
      setImmediate(() => { cb(resp); behaviour(resp, req); });
      return req;
    } }, get: undefined }));
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('../controllers/metaLeadAdsController').graphGet as (p: string, t: string) => Promise<any>;
  }
  it('rejects when the connection drops mid-reply (used to hang forever)', async () => {
    const graphGet = loadWith((resp) => { resp.emit('data', '{"da'); resp.emit('aborted'); resp.emit('close'); });
    await expect(graphGet('x', 't')).rejects.toThrow(/dropped|closed early/);
  });
  it('rejects when the reply errors out', async () => {
    const graphGet = loadWith((resp) => { resp.emit('error', new Error('read ECONNRESET')); });
    await expect(graphGet('x', 't')).rejects.toThrow(/ECONNRESET/);
  });
  it('resolves a normal reply', async () => {
    const graphGet = loadWith((resp) => { resp.emit('data', '{"data":[1]}'); resp.emit('end'); resp.emit('close'); });
    await expect(graphGet('x', 't')).resolves.toEqual({ data: [1] });
  });
});
