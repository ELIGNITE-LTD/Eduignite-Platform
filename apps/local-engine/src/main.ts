import { createEngine } from './engine';
import { startBeacon } from './lan/discovery';

/**
 * Starts the engine. The desktop app runs this as a child process and gives it a data folder; it listens on the loopback address
 * only, unless server mode is switched on (then it also listens on the school network, after pairing).
 */
const dataDir = process.env.EDUIGNITE_DATA_DIR || './data';
const port = Number(process.env.EDUIGNITE_ENGINE_PORT || 34614);
// Server mode (EDUIGNITE_SERVER_MODE=on) listens on the school network; other computers must be paired first (src/lan/pairing.ts).
const serverMode = process.env.EDUIGNITE_SERVER_MODE === 'on';
const host = process.env.EDUIGNITE_ENGINE_HOST || (serverMode ? '0.0.0.0' : '127.0.0.1');
if (serverMode) process.env.EDUIGNITE_ENGINE_HOST = host;

const engine = createEngine({ dataDir });
engine.server.listen(port, host, () => {
  console.log(`[local-engine] listening on http://${host}:${port}/api/v1`);
  // Server mode answers "where is the school computer?" on the network, so other computers need not type an address.
  if (serverMode) {
    const school = () => String((engine.db.prepare('SELECT name FROM schools LIMIT 1').get() as { name?: string } | undefined)?.name ?? '');
    startBeacon({ port, school }).catch((err) => console.log(`[local-engine] discovery off: ${err.message}`));
  }
});
process.on('SIGTERM', () => { void engine.close().then(() => process.exit(0)); });
