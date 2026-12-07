// _dbg/mix_v82.js - v8.2 关键位蒸馏混合（rapfi 关键位标签 ×W）
const fs = require('fs');
const WEIGHT = Number(process.argv[2] || 3);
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
const critical = dataLines('D:/gomoku/_dbg/dump_critical.txt');

const ours = [...shallow, ...mid, ...deep3s, ...deep10s];
const rapfiPart = [];
for (let i = 0; i < WEIGHT; i++) rapfiPart.push(...critical);
const out = [...ours, ...rapfiPart];
fs.writeFileSync('D:/gomoku/_dbg/mix_v82.txt', out.join('\n') + '\n');
console.log(`v8.2 x${WEIGHT}: ours=${ours.length} critical=${critical.length}x${WEIGHT} total=${out.length}`);