import { mkdtemp, writeFile, symlink, link, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectSalesAudio, salesFileName } from '../mcp/salesRecordings';
import { McpAudioResult, MAX_RECORDING_BYTES } from '../mcp/recordings';
import { tools, canUseTool } from '../mcp/tools';

test('sales recording scope is separate from Callyzer and Outpero', () => {
  const scope = 'mcp_sales_recordings_read';
  const identity: any = { user: { role: 'TENANT_ADMIN' }, modules: { leads: true }, permissions: ['mcp_connect', scope, 'manage_leads'] };
  for (const t of tools.filter(t => t.scope === scope)) {
    expect(canUseTool(identity, ['mcp_connect', 'mcp_counselor_recordings_read', 'mcp_recordings_read'], t)).toBe(false);
    expect(canUseTool(identity, ['mcp_connect', scope], t)).toBe(true);
  }
});

test.each(['../secret', 'uploads/sales-calls/../../secret', 'https://example.test/file', 'uploads/sales-calls/a/b.wav', '/uploads/sales-calls/123-ab.wav'])('rejects unsafe path %s', path => {
  expect(() => salesFileName(path)).toThrow('recording_not_found');
});

test('read-only file checks, byte cap, symlink/hardlink denial, size consistency', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sales-mcp-'));
  const filename = '123-abc.wav';
  const row = { _id: 'record', audioUrl: 'uploads/sales-calls/' + filename, fileSize: 12 };
  try {
    await writeFile(join(root, filename), Buffer.from('RIFF0000WAVE'));
    expect(await inspectSalesAudio(row, false, root)).toMatchObject({ storageHealth: 'readable', bytes: 12, audioRetrievalSupported: true });
    const audio = await inspectSalesAudio(row, true, root);
    expect(audio).toBeInstanceOf(McpAudioResult);
    expect((audio as McpAudioResult).toResult().content[1]).toMatchObject({ type: 'audio', mimeType: 'audio/wav' });
    await expect(inspectSalesAudio({ ...row, fileSize: 999 }, true, root)).rejects.toThrow('recording_unavailable');
    await symlink(filename, join(root, '124-abc.wav'));
    await expect(inspectSalesAudio({ ...row, audioUrl: 'uploads/sales-calls/124-abc.wav' }, true, root)).rejects.toThrow('recording_unavailable');
    await link(join(root, filename), join(root, '125-abc.wav'));
    await expect(inspectSalesAudio(row, true, root)).rejects.toThrow('recording_unavailable');
    const large = Buffer.alloc(MAX_RECORDING_BYTES + 1);
    large.write('RIFF0000WAVE');
    await writeFile(join(root, '126-abc.wav'), large);
    const largeRow = { ...row, audioUrl: 'uploads/sales-calls/126-abc.wav', fileSize: large.length };
    expect(await inspectSalesAudio(largeRow, false, root)).toMatchObject({ storageHealth: 'readable', audioRetrievalSupported: false });
    await expect(inspectSalesAudio(largeRow, true, root)).rejects.toThrow('recording_too_large');
  } finally { await rm(root, { recursive: true, force: true }); }
});
