const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

test('Firefox capture tools over stdio', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tag-assistant-'));
  const client = new Client({ name: 'test', version: '1' });
  t.after(async () => {
    await client.close();
    await rm(dir, { recursive: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(__dirname, 'server.cjs'), dir],
    })
  );
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  const read = async (...args) => JSON.parse((await call(...args)).content[0].text);
  assert.equal((await call('get_metrics')).isError, true);
  const file = 'tag-assistant-1700000000000.json';
  const hit = { timestamp: 2, type: 'GA4 Hit', tagId: 'G-A', eventName: 'purchase' };
  await writeFile(
    join(dir, file),
    JSON.stringify({
      version: 1,
      exportedAt: 1700000000000,
      hits: [
        { timestamp: 1, type: 'GTM Container Load', tagId: 'GTM-A' },
        { ...hit, clientId: 'private' },
        { ...hit, timestamp: 3 },
      ],
    })
  );
  await writeFile(join(dir, 'other.json'), '{}');
  assert.deepEqual((await read('list_captures')).items, [file]);
  assert.deepEqual((await read('get_history', { file, offset: 1, limit: 1 })).items, [hit]);
  assert.deepEqual((await read('get_metrics')).byEvent, { purchase: 2 });
  assert.equal((await read('get_metrics', { eventName: 'purchase', from: 2, to: 3 })).total, 1);
  assert.equal((await call('get_history', { file: '../other.json' })).isError, true);
});
