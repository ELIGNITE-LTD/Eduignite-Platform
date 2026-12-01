import { createEngine } from './engine';

/**
 * Starts the engine. The desktop app runs this as a child process and gives it a data folder; it listens on the loopback address
 * only, unless server mode is switched on (then it also listens on the school network, after pairing).
 */
const dataDir = process.env.EDUIGNITE_DATA_DIR || './data';
const port = Number(process.env.EDUIGNITE_ENGINE_PORT || 34614);
const host = process.env.EDUIGNITE_ENGINE_HOST || '127.0.0.1';

const engine = createEngine({ dataDir });
engine.server.listen(port, host, () => console.log(`[local-engine] listening on http://${host}:${port}/api/v1`));
process.on('SIGTERM', () => { void engine.close().then(() => process.exit(0)); });
