// Prepare the engine to ship inside the desktop installer: dist/ (the bundle, its schema, the contract files) plus the one native module
// it needs, the encrypted SQLite driver, with the build made for Electron's Node (not the Node that builds the installer).
//
//   node scripts/package-for-electron.js [--electron 33.2.1] [--platform win32] [--arch x64] [--out dist-electron]
//
// Run `npm run build` first. The binary is fetched with prebuild-install, so no compiler is needed and it works from any operating system.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};

function electronVersion() {
  try {
    const desktop = JSON.parse(fs.readFileSync(path.join(root, '..', 'desktop', 'package.json'), 'utf8'));
    return String(desktop.devDependencies.electron).replace(/^[^\d]*/, '');
  } catch {
    return '33.2.1';
  }
}

const electron = arg('electron', electronVersion());
const platform = arg('platform', process.platform);
const archName = arg('arch', process.arch);
const out = path.resolve(root, arg('out', 'dist-electron'));

if (!fs.existsSync(path.join(root, 'dist', 'engine.js'))) {
  console.error('dist/engine.js is missing. Run `npm run build` first.');
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'dist'), out, { recursive: true });
// The static answers and recorded shapes the engine serves (see contract/).
fs.cpSync(path.join(root, 'contract'), path.join(out, 'contract'), { recursive: true });

// Only what the driver needs at run time: its package.json and lib/, plus the helpers it requires.
const modules = path.join(root, 'node_modules');
function copyModule(name, only) {
  const from = path.join(modules, name);
  if (!fs.existsSync(from)) throw new Error(`${name} is not installed. Run npm install in apps/local-engine.`);
  const to = path.join(out, 'node_modules', name);
  fs.mkdirSync(to, { recursive: true });
  for (const entry of only) {
    const src = path.join(from, entry);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(to, entry), { recursive: true });
  }
  return to;
}
const driver = copyModule('better-sqlite3-multiple-ciphers', ['package.json', 'lib', 'LICENSE']);
for (const dep of ['bindings', 'file-uri-to-path']) {
  if (fs.existsSync(path.join(modules, dep))) copyModule(dep, ['package.json', 'bindings.js', 'index.js', 'lib']);
}

const prebuild = path.join(modules, 'prebuild-install', 'bin.js');
const result = spawnSync(process.execPath, [prebuild, '--runtime=electron', `--target=${electron}`, `--platform=${platform}`, `--arch=${archName}`], {
  cwd: driver, stdio: 'inherit',
});
if (result.status !== 0 || !fs.existsSync(path.join(driver, 'build', 'Release', 'better_sqlite3.node'))) {
  console.error(`Could not fetch the SQLite driver for Electron ${electron} (${platform}-${archName}).`);
  process.exit(1);
}
console.log(`Engine packaged in ${out} for Electron ${electron} ${platform}-${archName}.`);
