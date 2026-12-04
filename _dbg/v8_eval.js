// _dbg/v8_eval.js - v8.x 候选快速评估：信号位静态读数 + 深度量尺
// 用法: node _dbg/v8_eval.js <权重bin>
const { execSync } = require('child_process');
const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const BIN = process.argv[2] || 'D:/gomoku/_dbg/nnue_v8.bin';

// 信号位（全部来自 Rapfi 对局复盘，含 Rapfi 裁判的 ground truth）
const SIGNALS = {
  'ply7 (truth: white mated)':      '7,7 7,8 6,8 5,9 8,6 5,10 8,7',
  'ply8 after (8,5) (truth: black +M13)': '7,7 7,8 6,8 5,9 8,6 5,10 8,7 8,5',
  'm12 base (expected (6,5))':      '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7 6,9 5,7',
  'n15 base (expected (5,10))':     '7,7 7,6 6,6 8,8 6,7 8,7 6,8 6,9 6,5 6,4 8,6 9,5 5,9 4,10',
  'n17 base (expect (3,9), loss band)': '7,7 7,6 6,6 8,8 6,7 8,7 6,8 6,9 6,5 6,4 8,6 9,5 5,9 4,10 5,7 4,6 4,8',
};
for (const [name, moves] of Object.entries(SIGNALS)) {
  const out = execSync(`"${CLI}" eval --nnue "${BIN}" ${moves}`, { encoding: 'utf8' });
  const m = out.match(/classical=(-?\d+) nnue=(-?\d+)/);
  if (m) console.log(`${name.padEnd(38)} classical=${m[1].padStart(9)} nnue=${m[2].padStart(9)}`);
}
// 深度量尺（NNUE 路径，10s）
const DEPTH = {
  'g2-ply7': '7,7 7,8 6,8 5,9 8,6 5,10 8,7',
  'm12': '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7 6,9 5,7',
  'm10': '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7',
};
let td = 0, tn = 0;
for (const [name, moves] of Object.entries(DEPTH)) {
  const out = execSync(`"${CLI}" search --level 2 --budget 10000 --nnue "${BIN}" ${moves}`, { encoding: 'utf8' });
  const m = out.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  if (m) { td += Number(m[4]); tn += Number(m[5]); console.log(`depth ${name.padEnd(8)} d=${m[4]} nodes=${m[5]} move=(${m[1]},${m[2]}) score=${m[3]}`); }
}
console.log(`=== v8_eval: totalDepth=${td} totalNodes=${tn} ===`);