import { counselorDateRange } from '../mcp/counselorCalls';
import { readCallyzerAudio } from '../mcp/recordings';
import { tools, canUseTool, validateArguments } from '../mcp/tools';

const tenantId = '111111111111111111111111';
const recordId = '222222222222222222222222';
test('December date selection is inclusive IST, independent of sync date', () => {
  const range = counselorDateRange('2026-12-01', '2026-12-22');
  expect(range.$gte.toISOString()).toBe('2026-11-30T18:30:00.000Z');
  expect(range.$lt.toISOString()).toBe('2026-12-22T18:30:00.000Z');
  expect(() => counselorDateRange('2026-02-30', '2026-03-01')).toThrow('invalid_arguments');
  expect(() => counselorDateRange('2026-12-22', '2026-12-01')).toThrow('invalid_arguments');
  expect(() => counselorDateRange('2026-01-01', '2026-12-22')).toThrow('invalid_arguments');
});
test('human call tools require new scope and native permission', () => {
  const t = tools.find(x => x.name === 'codebegun_counselor_calls')!;
  const scope = 'mcp_counselor_recordings_read';
  const i: any = { user: { role: 'TENANT_ADMIN' }, modules: { leads: true }, permissions: ['mcp_connect', scope, 'manage_leads'] };
  expect(canUseTool(i, ['mcp_connect', 'mcp_recordings_read'], t)).toBe(false);
  expect(canUseTool(i, ['mcp_connect', scope], t)).toBe(true);
  expect(() => validateArguments(t, { startDate: '2026-12-01' })).toThrow('invalid_arguments');
  expect(() => validateArguments(t, { startDate: '2026-12-01', endDate: '2026-12-22', tenantId })).toThrow('invalid_arguments');
});
test('rejects arbitrary provider URLs and foreign keys; returns stored audio only', async () => {
  const previous = process.env.MCP_RECORDING_STORAGE;
  const spy = jest.spyOn(global, 'fetch').mockImplementation(async () => new Response(Buffer.from('ID3synthetic')));
  process.env.MCP_RECORDING_STORAGE = JSON.stringify({ tenantId, zone: 'recordings', hostname: 'storage.bunnycdn.com', readOnlyKey: 'synthetic-read-only-password' });
  const call = { _id: recordId, callyzerId: 'human-id', recordingKey: 'https://evil.example/audio' };
  try {
    await expect(readCallyzerAudio(tenantId, call)).rejects.toThrow('recording_not_found');
    expect(spy).not.toHaveBeenCalled();
    const r = await readCallyzerAudio(tenantId, { ...call, recordingKey: 'callyzer-recordings/' + tenantId + '/human-id' });
    expect(r.toResult().content[1]).toMatchObject({ type: 'audio', mimeType: 'audio/mpeg' });
    expect(JSON.stringify(r.toResult())).not.toContain('synthetic-read-only-password');
  } finally {
    spy.mockRestore();
    if (previous === undefined) delete process.env.MCP_RECORDING_STORAGE; else process.env.MCP_RECORDING_STORAGE = previous;
  }
});
