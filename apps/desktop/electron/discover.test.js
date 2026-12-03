// Run with: node --test electron/discover.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const { discoverSchoolServers } = require('./discover');

test('finds a school server that answers the broadcast and ignores other replies', async () => {
  const server = dgram.createSocket('udp4');
  server.on('message', (msg, from) => {
    server.send(Buffer.from('garbage'), from.port, from.address);
    server.send(Buffer.from(JSON.stringify({ app: 'eduignite-engine', v: 1, school: 'Lycée de Test', port: 34614 })), from.port, from.address);
  });
  await new Promise((r) => server.bind(0, '127.0.0.1', r));
  try {
    const found = await discoverSchoolServers({ timeoutMs: 400, udpPort: server.address().port, targets: ['127.0.0.1'] });
    assert.deepEqual(found, [{ address: '127.0.0.1', port: 34614, school: 'Lycée de Test', url: 'http://127.0.0.1:34614' }]);
  } finally { server.close(); }
});

test('returns an empty list when nobody answers', async () => {
  assert.deepEqual(await discoverSchoolServers({ timeoutMs: 250, udpPort: 47998, targets: ['127.0.0.1'] }), []);
});
