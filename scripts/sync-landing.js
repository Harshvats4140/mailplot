const fs = require('fs');
const path = require('path');

const publicDir = path.join(__dirname, '..', 'public');
const source = path.join(publicDir, 'landing.html');
const target = path.join(publicDir, 'index.html');

const checkOnly = process.argv.includes('--check');
const srcHtml = fs.readFileSync(source, 'utf8');
const dstHtml = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';

if (checkOnly) {
  if (srcHtml !== dstHtml) {
    console.error('public/index.html is out of sync with public/landing.html. Run: node scripts/sync-landing.js');
    process.exit(1);
  }
  console.log('OK: public/index.html matches public/landing.html');
} else {
  fs.writeFileSync(target, srcHtml, 'utf8');
  console.log('Synced public/landing.html -> public/index.html');
}
