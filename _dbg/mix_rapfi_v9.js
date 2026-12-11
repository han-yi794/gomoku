// _dbg/mix_rapfi_v9.js - v9 candidate mix: the v8 champion structure + the NEW deep-label
// tier (Rapfi 1500ms unlimited-depth from the 3-hourly CI runs). The data-tweak route is
// closed (§13.3 negative family); teacher DEPTH is the one untested axis.
// usage: node _dbg/mix_rapfi_v9.js [deepWeight=2]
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
function dedupe(lines) {
  const seen = new Set(); const out = [];
  for (const line of lines) {
    const tab = line.indexOf('\t'); if (tab < 0) continue;
    const feats = line.slice(tab + 1);
    if (seen.has(feats)) continue;
    seen.add(feats); out.push(line);
  }
  return out;
}

// usage: node _dbg/mix_rapfi_v9.js [deepWeight=2] [--with-v8tier]
// 2026-12-12 修正：默认【不含】v8 游戏位档——dump_rapfi_a/b/c 现为 42k 全量，而冠军
// 是「1605 ×3」，42k×3 正是已判负的 v8s1 配置（7/9，§13.3）。默认配方 = 基础档 +
// 1500ms 深档（唯一未测轴）；要带 v8 档需显式 --with-v8tier。
const weight = +(process.argv[2] || 2);
const withV8 = process.argv.includes('--with-v8tier');
const shallow = dataLines(nn + 'dump_v2.txt');
const mid = dataLines(nn + 'dump_v4.txt');
const deep3s = loadSome([nn + 'dump_v6.txt', 'D:/gomoku/_dbg/v6_more.txt'], '3s-sanitized');
const deep10s = loadSome([nn + 'dump_v6deep.txt', 'D:/gomoku/_dbg/v6deep_more.txt'], '10s-deep');
const v8Tier = withV8 ? dedupe(loadSome([nn + 'dump_rapfi_a.txt', nn + 'dump_rapfi_b.txt', nn + 'dump_rapfi_c.txt',
                                         'D:/gomoku/_dbg/dump_rapfi_probe.txt'], 'rapfi-teacher-v8')) : [];
const deep1500 = dedupe(loadSome([nn + 'dump_rapfi_d.txt', 'D:/gomoku/_dbg/dump_rapfi_ci.txt'],
                                 'rapfi-deep-1500'));

const out = [...shallow, ...mid, ...deep3s, ...deep10s, ...v8Tier, ...v8Tier, ...v8Tier];
for (let i = 0; i < weight; i++) out.push(...deep1500);
fs.writeFileSync('D:/gomoku/_dbg/mix_v9.txt', out.join('\n') + '\n');
console.log(`mix_v9: shallow=${shallow.length} mid=${mid.length} 3s=${deep3s.length} 10s=${deep10s.length} v8tier=${withV8 ? v8Tier.length + 'x3' : 'off'} deep1500=${deep1500.length}x${weight} total=${out.length}`);