const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const dirs = ['server', 'public/js', 'tests', 'scripts'];

function collectJs(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectJs(full));
    else if (entry.name.endsWith('.js')) results.push(full);
  }
  return results;
}

const files = dirs.flatMap(d => collectJs(path.join(root, d)));
let failed = 0;

for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(`FAIL ${path.relative(root, file)}\n${err.stderr.toString()}`);
  }
}

console.log(`Checked ${files.length} JS files — failures: ${failed}`);
if (failed > 0) process.exit(1);
