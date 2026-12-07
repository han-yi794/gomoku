// _dbg/critical_positions.js - 提取「关键位」清单（供 rapfi_labels.js 打标）
// 来源：① 全部 Rapfi 对局日志的每个局面（我们的败局复盘区）；② 9 个夹具局面；
//      ③ depth_bench 的 8 个局面；④ 各对局中 analyze_games 标记过的致命手前后 ply。
// 输出：_dbg/critical_positions.jsonl（每行一个着手序列）。
const fs = require('fs');
const out = [];
const seen = new Set();
function add(seq) {
  const key = seq.map((m) => `${m[0]},${m[1]}`).join(' ');
  if (!key || seen.has(key)) return;
  seen.add(key);
  out.push(seq);
}

// 1. 对局日志局面（4-25 手起，每局全 ply；日志着法是 {x,y} 对象，先归一成 [x,y]）
const norm = (arr) => arr.map((m) => [m.x, m.y]);
for (const log of ['rapfi_match_hard_base.jsonl', 'rapfi_match_b4fix.jsonl', 'rapfi_match_fused.jsonl', 'rapfi_match_threat.jsonl', 'rapfi_match_v8.jsonl']) {
  const p = 'D:/gomoku/_dbg/' + log;
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const g = JSON.parse(line);
    for (let n = 4; n <= g.plies; n++) add(norm(g.moves.slice(0, n)));
  }
}

// 2. 夹具局面（9 个）
const FIX = [
  [7,7],[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8],
];
const FIX_LINES = {
  n1: 1, n13: 13, n15: 15, n17: 17,
};
for (const [tag, n] of Object.entries(FIX_LINES)) add(FIX.slice(0, n));
add([[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7]].slice(0, 7));   // m8
add([[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7]].slice(0, 9));  // m10
add([[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7],[7,9],[7,5],[8,4]].slice(0, 11)); // m12
add([[7,7],[7,8],[8,6],[6,8],[8,8],[9,9],[9,7],[8,7],[9,6],[10,6],[9,5],[9,4],[7,5]].slice(0, 13)); // m13
add([[7,7],[7,8],[6,8],[5,9],[8,6],[5,10],[9,5],[10,4],[9,7],[10,8],[10,6]].slice(0, 11)); // m11

// 3. depth_bench 局面
const DB = [
  '7,7 7,8 6,8 5,9 8,6 5,10 8,7', '7,7 7,8 6,8 5,9 8,6 5,10 8,7 8,5', '7,7 7,8 6,8 5,9 8,6 5,10 8,7 8,5 9,7 10,7 9,6',
  '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7 6,9 5,7', '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7',
  '7,7 7,6 6,6 8,8 6,7 8,7 8,5 9,7 10,7 9,6 9,8 5,7',
  '7,7 7,6 6,6 8,8 6,7 8,7 6,8 6,9 6,5 6,4 8,6 9,5 5,9 4,10 5,7 4,6 4,8',
];
for (const s of DB) add(s.split(' ').map((m) => m.split(',').map(Number)));

// 4. 每局致命手的前后 4 个 ply（复盘出的翻盘区）
for (const log of ['rapfi_match_v8.jsonl']) {
  const p = 'D:/gomoku/_dbg/' + log;
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const g = JSON.parse(line);
    for (let n = Math.max(4, g.plies - 12); n <= g.plies; n++) add(norm(g.moves.slice(0, n)));
  }
}

fs.writeFileSync('D:/gomoku/_dbg/critical_positions.jsonl', out.map((s) => JSON.stringify(s)).join('\n') + '\n');
console.log(`critical positions: ${out.length}`);