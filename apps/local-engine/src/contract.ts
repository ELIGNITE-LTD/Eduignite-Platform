import fs from 'node:fs';
import path from 'node:path';

/**
 * The files recorded from the cloud API (contract/): response shapes, and the whole answer of a few school-independent endpoints. They
 * ship with the engine. In development they are in the package's contract folder; bundled, they sit next to engine.js.
 */
function contractDir(): string {
  const candidates = [path.join(__dirname, 'contract'), path.join(__dirname, '..', 'contract'), path.join(__dirname, '..', '..', 'contract')];
  for (const c of candidates) if (fs.existsSync(path.join(c, 'shapes.json'))) return c;
  throw new Error('The contract files (shapes.json) were not found next to the engine.');
}

const cache = new Map<string, unknown>();
function read<T>(...parts: string[]): T {
  const file = path.join(contractDir(), ...parts);
  if (!cache.has(file)) cache.set(file, JSON.parse(fs.readFileSync(file, 'utf-8')));
  return cache.get(file) as T;
}

export type Shape = string | Shape[] | { [k: string]: Shape };

/** The cloud's answer for this endpoint, as recorded, whole. For school-independent catalogues and settings. */
export function staticBody<T = any>(name: string): T {
  return JSON.parse(JSON.stringify(read<T>('static', `${name}.json`)));
}

export function shapeOf(name: string): Shape {
  return (read<Record<string, { shape: Shape }>>('shapes.json')[name]).shape;
}

/**
 * A harmless, empty answer in the recorded shape: zeros, empty text, false, no items, and no next or previous page. Used for what an
 * offline school does not have (community, surveys, platform events), so the shared screens show "nothing here" instead of an error.
 */
export function neutral(shape: Shape, key = ''): unknown {
  if (typeof shape === 'string') {
    if (key === 'next' || key === 'previous') return null;
    return shape === 'string' ? '' : shape === 'number' ? 0 : shape === 'boolean' ? false : null;
  }
  if (Array.isArray(shape)) return [];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(shape)) out[k] = neutral(v, k);
  return out;
}
