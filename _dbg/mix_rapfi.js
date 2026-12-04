// _dbg/mix_rapfi.js - Rapfi 蒸馏版混合集（v8）
// 结构：我方浅/中档（保分布覆盖）+ 30s 消毒深集（保战术锐度）+ Rapfi 强教师集 ×3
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
function loadSome(parts, name) {
  const out = [];
  for (const p of parts) if (fs.existsSync(p)) out.push(...dataLines(p));
  if (out.length < 50) throw new Error(name + ' too small: ' + out.length);
  return out;
}

const shallow = dataLines(nn + 'dump_v2.txt');
const mid = dataLines(nn + 'dump_v4.txt');
const deep3s = loadSome([nn + 'dump_v6.txt', 'D:/gomoku/_dbg/v6_more.txt'], '3s-sanitized');
const deep10s = loadSome([nn + 'dump_v6deep.txt', 'D:/gomoku/_dbg/v6deep_more.txt'], '10s-deep');
const rapfi = loadSome([nn + 'dump_rapfi_a.txt', nn + 'dump_rapfi_b.txt', nn + 'dump_rapfi_c.txt',
                        'D:/gomoku/_dbg/dump_rapfi_probe.txt'], 'rapfi-teacher');

// 去重：worker 重启会重打已标局面，按特征串去重（保留首次出现的标签）
const seenFeat = new Set();
const uniqRapfi = [];
for (const line of rapfi) {
  const tab = line.indexOf('\t');
  if (tab < 0) continue;
  const feats = line.slice(tab + 1);
  if (seenFeat.has(feats)) continue;
  seenFeat.add(feats);
  uniqRapfi.push(line);
}
const out = [...shallow, ...mid, ...deep3s, ...deep10s, ...uniqRapfi, ...uniqRapfi, ...uniqRapfi];
fs.writeFileSync('D:/gomoku/_dbg/mix_v8.txt', out.join('\n') + '\n');
console.log(`mix_v8: shallow=${shallow.length} mid=${mid.length} 3s=${deep3s.length} 10s=${deep10s.length} rapfi=${rapfi.length}->${uniqRapfi.length}x3 total=${out.length}`);