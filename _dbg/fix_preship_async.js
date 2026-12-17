// _dbg/fix_preship_async.js - preship_check.js 的指纹段包进 async 函数（CJS 下 top-level await 非法）
const fs = require('fs');
const p = 'D:/gomoku/_dbg/preship_check.js';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('async function runFingerprint')) { console.log('already patched'); process.exit(0); }
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const toNl = (t) => t.split('\n').join(NL);
const n = (oldS, newS) => { const o = toNl(oldS), w = toNl(newS); if (!s.includes(o)) throw new Error('anchor missing: ' + o.slice(0, 50)); s = s.replace(o, w); };

n(`const wantFp = process.argv.includes('--fingerprint');
if (wantFp) {
  console.log('[4] behavioral fingerprint (needs a quiet machine)');`,
`const wantFp = process.argv.includes('--fingerprint');
async function runFingerprint() {
  console.log('[4] behavioral fingerprint (needs a quiet machine)');`);

n(`} else {
  console.log('[4] fingerprint skipped (pass --fingerprint to run; timing-sensitive → quiet machine)');
}

console.log('');
console.log(fails === 0 ? '=== preship_check: PASS ===' : '=== preship_check: ' + fails + ' FAILURE(S) ===');
process.exit(fails === 0 ? 0 : 1);`,
`}

if (wantFp) {
  runFingerprint().then(() => {
    console.log('');
    console.log(fails === 0 ? '=== preship_check: PASS ===' : '=== preship_check: ' + fails + ' FAILURE(S) ===');
    process.exit(fails === 0 ? 0 : 1);
  });
} else {
  console.log('[4] fingerprint skipped (pass --fingerprint to run; timing-sensitive → quiet machine)');
  console.log('');
  console.log(fails === 0 ? '=== preship_check: PASS ===' : '=== preship_check: ' + fails + ' FAILURE(S) ===');
  process.exit(fails === 0 ? 0 : 1);
}`);
fs.writeFileSync(p, s);
console.log('preship_check: fingerprint wrapped in an async function');