import test from 'node:test';
import assert from 'node:assert/strict';
import { discover, startBeacon } from '../src/lan/discovery';

test('a computer finds the school server by asking the network', async () => {
  const beacon = await startBeacon({ port: 34614, school: () => 'Lycée Bilingue de Mvog-Mbi', udpPort: 0, bind: '127.0.0.1' });
  try {
    const found = await discover({ timeoutMs: 500, udpPort: beacon.udpPort, targets: ['127.0.0.1'] });
    assert.equal(found.length, 1);
    assert.deepEqual(found[0], { address: '127.0.0.1', port: 34614, school: 'Lycée Bilingue de Mvog-Mbi' });
  } finally { beacon.close(); }
});

test('nothing answering means an empty list, and strangers are ignored', async () => {
  assert.deepEqual(await discover({ timeoutMs: 300, udpPort: 47999, targets: ['127.0.0.1'] }), []);
});
