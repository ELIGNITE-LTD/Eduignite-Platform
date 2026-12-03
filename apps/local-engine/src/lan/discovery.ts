import dgram from 'node:dgram';

/**
 * Finding the school computer without typing an address. The school server answers a small UDP broadcast with its school name and port;
 * the asking computer learns the address from the reply itself. Nothing but the school's public name and the port is sent.
 */
export const DISCOVERY_PORT = 47821;
const QUESTION = 'EDUIGNITE-DISCOVER?';
export type Found = { address: string; port: number; school: string };

export function startBeacon(options: { port: number; school: () => string; udpPort?: number; bind?: string }): Promise<{ close: () => void; udpPort: number }> {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', reject);
    sock.on('message', (msg, from) => {
      if (msg.toString('utf8').trim() !== QUESTION) return;
      const reply = Buffer.from(JSON.stringify({ app: 'eduignite-engine', v: 1, school: options.school(), port: options.port }));
      sock.send(reply, from.port, from.address);
    });
    sock.bind(options.udpPort ?? DISCOVERY_PORT, options.bind ?? '0.0.0.0', () => {
      resolve({ udpPort: sock.address().port, close: () => { try { sock.close(); } catch { /* already closed */ } } });
    });
  });
}

export function discover(options: { timeoutMs?: number; udpPort?: number; targets?: string[] } = {}): Promise<Found[]> {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const found = new Map<string, Found>();
    const finish = () => { try { sock.close(); } catch { /* already closed */ } resolve([...found.values()]); };
    sock.on('error', finish);
    sock.on('message', (msg, from) => {
      try {
        const m = JSON.parse(msg.toString('utf8')) as { app?: string; school?: string; port?: number };
        if (m.app !== 'eduignite-engine' || !Number.isInteger(m.port)) return;
        found.set(`${from.address}:${m.port}`, { address: from.address, port: Number(m.port), school: String(m.school ?? '') });
      } catch { /* not ours */ }
    });
    sock.bind(0, () => {
      sock.setBroadcast(true);
      const q = Buffer.from(QUESTION);
      for (const t of options.targets ?? ['255.255.255.255']) sock.send(q, options.udpPort ?? DISCOVERY_PORT, t);
      setTimeout(finish, options.timeoutMs ?? 1500);
    });
  });
}
