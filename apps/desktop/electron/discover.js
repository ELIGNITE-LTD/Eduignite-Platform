// Finds the school computer on the network without typing its address (client side of apps/local-engine/src/lan/discovery.ts).
const dgram = require('node:dgram');

const DISCOVERY_PORT = 47821;
const QUESTION = 'EDUIGNITE-DISCOVER?';

function discoverSchoolServers(options = {}) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const found = new Map();
    const finish = () => { try { sock.close(); } catch (e) { /* already closed */ } resolve([...found.values()]); };
    sock.on('error', finish);
    sock.on('message', (msg, from) => {
      try {
        const m = JSON.parse(msg.toString('utf8'));
        if (m.app !== 'eduignite-engine' || !Number.isInteger(m.port)) return;
        found.set(from.address + ':' + m.port, { address: from.address, port: m.port, school: String(m.school || ''), url: 'http://' + from.address + ':' + m.port });
      } catch (e) { /* not ours */ }
    });
    sock.bind(0, () => {
      sock.setBroadcast(true);
      const q = Buffer.from(QUESTION);
      for (const t of options.targets || ['255.255.255.255']) sock.send(q, options.udpPort || DISCOVERY_PORT, t);
      setTimeout(finish, options.timeoutMs || 1500);
    });
  });
}

module.exports = { DISCOVERY_PORT, discoverSchoolServers };
