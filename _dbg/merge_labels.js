// _dbg/merge_labels.js - merge true-new label files into the deep-tier collection
// usage: node _dbg/merge_labels.js <newfile1> [newfile2 ...]
const fs = require('fs');
const DEEP = 'D:/gomoku/_dbg/dump_rapfi_ci.txt';
const old = fs.existsSync(DEEP) ? fs.readFileSync(DEEP, 'utf8').split(/\r?\n/).filter(Boolean) : [];
const seen = new Set(old.map(l => l.slice(l.indexOf('\t') + 1)));
let totalAdded = 0;
for (const f of process.argv.slice(2)) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  let valid = 0, added = 0;
  const out = [];
  for (const l of lines) {
    if (!l) continue;
    const t = l.indexOf('\t');
    if (t < 0) continue;
    const feats = l.slice(t + 1);
    if (feats.split(' ').length !== 62) continue;
    valid++;
    if (!seen.has(feats)) { seen.add(feats); out.push(l); added++; }
  }
  fs.appendFileSync(DEEP, out.length ? out.join('\n') + '\n' : '');
  totalAdded += added;
  console.log(f + ': valid=' + valid + ' added=' + added);
}
console.log('deep-tier-now=' + (old.length + totalAdded) + ' (+' + totalAdded + ' this run)');