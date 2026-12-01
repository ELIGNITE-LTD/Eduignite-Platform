// After esbuild bundles the engine into dist/engine.js, the schema files it reads at run time must sit next to it (dist/schema).
const fs = require('node:fs');
const path = require('node:path');
const from = path.join(__dirname, '..', 'src', 'db', 'schema');
const to = path.join(__dirname, '..', 'dist', 'schema');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
console.log(`schema copied to ${to}`);
