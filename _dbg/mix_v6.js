// _dbg/mix_v6.js - 一次性：拼接 v6 训练混合集
// 浅 12621(v2) + 800ms 2927(v4) + 3s 消毒(v6 主文件 + _dbg/v6_more) + 10s 深(v6deep 主文件 + _dbg/v6deep_more)
// 深两组各 ×3 加权。
const fs = require('fs');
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
function loadOr(parts, name) {
  const out = [];
  for (const p of parts) out.push(...dataLines(p));
  if (out.length < 50) throw new Error(name + ' too small: ' + out.length);
  return out;
}

const shallow = dataLines(nn + 'dump_v2.txt');
const mid = dataLines(nn + 'dump_v4.txt');
const deep3s = loadOr([nn + 'dump_v6.txt', 'D:/gomoku/_dbg/v6_more.txt'], '3s-sanitized');
const deep10s = loadOr([nn + 'dump_v6deep.txt', 'D:/gomoku/_dbg/v6deep_more.txt'], '10s-deep');

const out = [...shallow, ...mid, ...deep3s, ...deep3s, ...deep3s, ...deep10s, ...deep10s, ...deep10s];
fs.writeFileSync('D:/gomoku/_dbg/mix_v6.txt', out.join('\n') + '\n');
console.log(`mix_v6: shallow=${shallow.length} mid=${mid.length} 3s=${deep3s.length}x3 10s=${deep10s.length}x3 total=${out.length}`);