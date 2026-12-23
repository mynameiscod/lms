/**
 * A Meta lead that names its ad but not the campaign (2026-12-23): ask the ad, try each token,
 * never throw, never overwrite what the lead already has.
 */
const calls: string[] = [];
jest.mock('https', () => ({
  get: (url: string, cb: (r: any) => void) => {
    calls.push(url);
    const u = new URL(url);
    const tok = u.searchParams.get('access_token');
    const body = tok === 'bad' ? { error: { message: 'no access', code: 10 } }
      : { name: 'Reel 7', adset: { id: 'as-7', name: 'AP 18-25' }, campaign: { id: 'c-7', name: 'Instagram Boost' } };
    const handlers: Record<string, any> = {};
    const resp = { on: (ev: string, fn: any) => { handlers[ev] = fn; return resp; } };
    setImmediate(() => { cb(resp); handlers.data?.(JSON.stringify(body)); handlers.end?.(); handlers.close?.(); });
    const req: any = { on: () => req, setTimeout: () => req, destroy: () => undefined };
    return req;
  },
}));
import { fillAdNames } from '../controllers/metaLeadAdsController';

describe('fillAdNames', () => {
  beforeEach(() => { calls.length = 0; });
  it('fills campaign, ad set and ad name from the ad, trying the next token after a refusal', async () => {
    const out = await fillAdNames({ id: 'l1', ad_id: 'ad-7', field_data: [] } as any, ['bad', 'good']);
    expect(out).toMatchObject({ ad_name: 'Reel 7', adset_id: 'as-7', adset_name: 'AP 18-25', campaign_id: 'c-7', campaign_name: 'Instagram Boost' });
    expect(calls).toHaveLength(2);
  });
  it('keeps what the lead already has; asks nothing when both names are there or there is no ad', async () => {
    const kept = await fillAdNames({ id: 'l2', ad_id: 'ad-7', ad_name: 'Mine', field_data: [] } as any, ['good']);
    expect(kept).toMatchObject({ ad_name: 'Mine', campaign_name: 'Instagram Boost' });
    calls.length = 0;
    await fillAdNames({ id: 'l3', ad_id: 'ad-7', ad_name: 'A', campaign_name: 'C', field_data: [] } as any, ['good']);
    await fillAdNames({ id: 'l4', field_data: [] } as any, ['good']);
    expect(calls).toHaveLength(0);
  });
  it('no token can read the ad: the lead comes back unchanged', async () => {
    const out = await fillAdNames({ id: 'l5', ad_id: 'ad-7', field_data: [] } as any, ['bad']);
    expect(out.campaign_name).toBeUndefined();
  });
});
