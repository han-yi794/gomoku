// _dbg/mix_sweep.js - v8 配比扫描：rapfi 标签 ×1 / ×2 / ×3 三档权重
// 用法: node _dbg/mix_sweep.js <rapfi权重倍数>
const fs = require('fs');
const WEIGHT = Number(process.argv[2] || 1);
const nn = 'D:/gomoku/native/nnue/';

function dataLines(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => {
    if (!l || l.startsWith('#')) return false;
    const parts = l.split('\t');
    if (parts.length !== 2) return false;
    const feats = parts[1].split(' ');
    return feats.length === 62 && feats.every((f) => f !== '' && Number.isFinite(Number(f)));
  });
}

const shallow = dataLines(nn + 'dump_v2.txt');
const mid = dataLines(nn + 'dump_v4.txt');
const deep3s = dataLines(nn + 'dump_v6.txt');
const deep10s = dataLines(nn + 'dump_v6deep.txt');

// Rapfi 标签：去重（按特征串）
const seen = new Set();
const rapfiUniq = [];
for (const f of ['dump_rapfi_a.txt', 'dump_rapfi_b.txt', 'dump_rapfi_c.txt']) {
  const p = nn + f;
  if (!fs.existsSync(p)) continue;
  for (const l of fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const t = l.indexOf('\t');
    if (t < 0) continue;
    const ft = l.slice(t + 1);
    if (seen.has(ft)) continue;
    seen.add(ft);
    rapfiUniq.push(l);
  }
}
const ours = [...shallow, ...mid, ...deep3s, ...deep10s];
const rapfiPart = [];
for (let i = 0; i < WEIGHT; i++) rapfiPart.push(...rapfiUniq);
const out = [...ours, ...rapfiPart];
fs.writeFileSync('D:/gomoku/_dbg/mix_sweep.txt', out.join('\n') + '\n');
console.log(`sweep x${WEIGHT}: ours=${ours.length} rapfi=${rapfiUniq.length}x${WEIGHT} total=${out.length}`);